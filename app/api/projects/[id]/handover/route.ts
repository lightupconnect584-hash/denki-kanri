import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { sendPushToUsers } from "@/lib/push";
import { syncProjectToGoogle } from "@/lib/googleCalendar";
import { syncSalesEntryForProject, currentMonthKey } from "@/lib/salesSync";

// 🔁 案件の引き継ぎ（管理者のみ）
// - 前任が協力会社: その場で旧案件を「完了（確認済）」にして支払い・請求の流れに乗せ、
//   続きは新しい案件として次の担当者に渡す。協力会社には引き継ぎと分からない（普通の完了承認に見える）
// - 前任が自社: 同じ案件のまま担当を付け替える（報告・写真・経費はそのまま次の担当者に見える）
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role: string }).role;
  const userId = (session.user as { id: string }).id;
  if (role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const body = await req.json();
  const toId = typeof body.toId === "string" ? body.toId : "";
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 2000) : "";
  if (!toId) return NextResponse.json({ error: "引き継ぎ先を選んでください" }, { status: 400 });

  const old = await prisma.project.findUnique({
    where: { id },
    include: {
      assignedTo: { select: { name: true, companyName: true, role: true } },
      inspections: { select: { workDate: true } },
    },
  });
  if (!old) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (old.assignedToId === toId) return NextResponse.json({ error: "すでにその担当者の案件です" }, { status: 400 });

  const to = await prisma.user.findUnique({ where: { id: toId }, select: { name: true, companyName: true, role: true } });
  if (!to) return NextResponse.json({ error: "引き継ぎ先が見つかりません" }, { status: 400 });

  const fromName = old.assignedTo ? (old.assignedTo.companyName || old.assignedTo.name) : "未割り当て";
  const toName = to.companyName || to.name;

  // ── 前任が協力会社: 完了＋請求へ。続きは新案件 ──
  if (old.assignedToId && old.assignedTo?.role === "PARTNER") {
    // 続きの新案件（内容・売上・材料費・管理者情報を引き継ぐ。協力会社への支払い金額と報告は旧案件に残す）
    const np = await prisma.project.create({
      data: {
        title: old.title,
        location: old.location,
        roomNumber: old.roomNumber,
        contractorName: old.contractorName,
        contractorPhone: old.contractorPhone,
        smsAllowed: old.smsAllowed,
        description: old.description,
        workType: old.workType,
        urgency: old.urgency,
        materialSupplied: old.materialSupplied,
        simpleReport: old.simpleReport,
        region: old.region,
        receivedAt: old.receivedAt,
        parkingInfo: old.parkingInfo,
        preferredContactAt: old.preferredContactAt,
        preferredVisitAt: old.preferredVisitAt,
        moveInDate: old.moveInDate,
        dueDate: old.dueDate,
        contactRequired: old.contactRequired,
        contactTag: old.contactTag,
        contactedAt: old.contactedAt,
        contactMethod: old.contactMethod,
        afterContactRequired: old.afterContactRequired,
        salesAmount: old.salesAmount,
        ...(old.salesBreakdown != null ? { salesBreakdown: old.salesBreakdown as Prisma.InputJsonValue } : {}),
        materialCost: old.materialCost,
        sekisuiNumber: old.sekisuiNumber,
        managerName: old.managerName,
        afterManagerName: old.afterManagerName,
        clientId: old.clientId,
        memo: [old.memo, `🔁 引き継ぎ元: /projects/${id}`].filter(Boolean).join("\n"),
        status: "ACCEPTED",
        assignedToId: toId,
        createdById: userId,
        handoverNote: note || null,
        handoverAt: new Date(),
        handoverFromName: fromName,
        notifyPartnerAt: new Date(),
      },
    });

    // 旧案件: 協力会社側はここで完了（確認済）。売上・材料費は新案件側で計上するためクリア
    // 引き継ぎの痕跡は残さない（協力会社には普通の完了承認に見える）
    await prisma.project.update({
      where: { id },
      data: {
        status: "CONFIRMED",
        salesAmount: null,
        salesBreakdown: Prisma.DbNull,
        materialCost: null,
        memo: [old.memo, `🔁 引き継ぎ済み・続きの案件: /projects/${np.id}`].filter(Boolean).join("\n"),
        notifyPartnerAt: new Date(),
      },
    });

    // 旧案件を売上集計へ（外注費=協力会社への支払い。売上は新案件の完了時に計上）
    let ym = old.billingMonth || "";
    if (!ym && old.inspections.length > 0) {
      const d = old.inspections.reduce((a, b) => (a > b.workDate ? a : b.workDate), old.inspections[0].workDate);
      ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    }
    await syncSalesEntryForProject(
      { id, title: old.title, location: old.location, amount: old.amount, assignedToId: old.assignedToId, salesAmount: null, materialCost: null, region: old.region, clientId: old.clientId },
      ym || currentMonthKey()
    );

    // ログは新案件側だけに残す
    await prisma.activityLog.create({
      data: { projectId: np.id, userId, action: "HANDOVER", detail: `🔁 引き継ぎ: ${fromName} → ${toName}` },
    }).catch(() => {});

    if (toId !== userId) {
      try {
        await sendPushToUsers([toId], {
          title: "🔁 引き継ぎ案件が届きました",
          body: old.title || "引き継ぎ案件",
          url: `/projects/${np.id}`,
        });
      } catch { /* 通知失敗は無視 */ }
    }

    await syncProjectToGoogle(np.id).catch(() => {});
    await syncProjectToGoogle(id).catch(() => {});
    return NextResponse.json({ success: true, newProjectId: np.id });
  }

  // ── 前任が自社（または未割り当て）: 同じ案件のまま担当を付け替え ──
  await prisma.project.update({
    where: { id },
    data: {
      assignedToId: toId,
      status: "ACCEPTED",
      // 新しい担当者が改めて日程を組む
      visitDate: null,
      visitTime: null,
      handoverNote: note || null,
      handoverAt: new Date(),
      handoverFromName: fromName,
      notifyPartnerAt: new Date(),
    },
  });

  await prisma.activityLog.create({
    data: { projectId: id, userId, action: "HANDOVER", detail: `🔁 引き継ぎ: ${fromName} → ${toName}` },
  }).catch(() => {});

  if (toId !== userId) {
    try {
      await sendPushToUsers([toId], {
        title: "🔁 引き継ぎ案件が届きました",
        body: old.title || "引き継ぎ案件",
        url: `/projects/${id}`,
      });
    } catch { /* 通知失敗は無視 */ }
  }

  await syncProjectToGoogle(id).catch(() => {});
  return NextResponse.json({ success: true });
}
