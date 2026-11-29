import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendPushToUsers } from "@/lib/push";
import { stripPostal } from "@/lib/stripPostal";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = (session.user as { id: string }).id;
  const role = (session.user as { role: string }).role;

  const projects = await prisma.project.findMany({
    where: role === "ADMIN"
      ? {}
      : {
          OR: [{ assignedToId: userId }, { subAssignees: { some: { userId } } }],
          status: { not: "REJECTED" },
        },
    include: {
      client: { select: { id: true, name: true, color: true } },
      assignedTo: { select: { id: true, name: true, companyName: true, color: true, phone: true } },
      subAssignees: { select: { amount: true, user: { select: { id: true, name: true, companyName: true, color: true } } } },
      createdBy: { select: { name: true, avatarUrl: true, thankYouEnabled: true, thankYouImageUrl: true, thankYouMessage: true } },
      // 一覧では workDate / status しか使わない。写真・見積もり本文は転送しない（通信量削減）
      inspections: { select: { id: true, workDate: true } },
      quotes: { select: { id: true, status: true } },
      comments: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  // 共同担当を平坦化（[{id,name,companyName,color,amount}]の形に）
  const flattened = projects.map((p) => ({
    ...p,
    subAssignees: p.subAssignees.map((sa) => ({ ...sa.user, amount: sa.amount })),
  }));

  // 協力会社には売上（積水請求額）・材料費を見せない
  if (role === "PARTNER") {
    const sanitized = flattened.map((p) => {
      const { salesAmount: _s, salesBreakdown: _sbd, materialCost: _m, managerName: _mn, afterManagerName: _an, memo: _memo, sekisuiNumber: _sn, client: _cl, ...rest } = p as typeof p & { salesAmount: number | null; salesBreakdown: unknown; materialCost: number | null; managerName: string | null; afterManagerName: string | null; memo: string | null; sekisuiNumber: string | null };
      void _s; void _sbd; void _m; void _mn; void _an; void _memo; void _sn; void _cl;
      // 応援費: 自分の分だけ見える。共同担当として入っている案件は「金額」も自分の応援費に置き換え
      const isMain = rest.assignedToId === userId;
      const mySub = rest.subAssignees.find((u) => u.id === userId);
      const subAssignees = rest.subAssignees.map((u) => ({ ...u, amount: u.id === userId ? u.amount : null }));
      const amount = isMain ? rest.amount : mySub ? (mySub.amount ?? null) : rest.amount;
      const amountBreakdown = isMain ? rest.amountBreakdown : null;
      const { clientId: _cid, ...clean } = rest;
      void _cid;
      const assignedTo = clean.assignedTo ? { ...clean.assignedTo, phone: null } : clean.assignedTo;
      // 前任の会社名は協力会社には渡さない。申し送りメモは次の主担当にのみ
      return { ...clean, assignedTo, amount, amountBreakdown, subAssignees, handoverFromName: null, handoverNote: isMain ? clean.handoverNote : null };
    });
    return NextResponse.json(sanitized);
  }
  // 管理者には協力会社メモを見せない
  const adminList = flattened.map((p) => {
    const { partnerMemo: _pm, ...rest } = p as typeof p & { partnerMemo: string | null };
    void _pm;
    return rest;
  });
  return NextResponse.json(adminList);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const role = (session.user as { role: string }).role;
  if (role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const userId = (session.user as { id: string }).id;
  const body = await req.json();

  const project = await prisma.project.create({
    data: {
      title: body.title,
      location: stripPostal(body.location),
      roomNumber: body.roomNumber || null,
      workType: body.workType || null,
      contractorName: body.contractorName || null,
      contractorPhone: body.contractorPhone || null,
      smsAllowed: body.smsAllowed ?? false,
      description: body.description,
      urgency: body.urgency || "LOW",
      materialSupplied: body.materialSupplied ?? false,
      simpleReport: body.simpleReport ?? false,
      amount: body.amount !== undefined && body.amount !== "" && body.amount !== null ? parseInt(body.amount) : null,
      salesAmount: body.salesAmount !== undefined && body.salesAmount !== "" && body.salesAmount !== null ? parseInt(body.salesAmount) : null,
      materialCost: body.materialCost !== undefined && body.materialCost !== "" && body.materialCost !== null ? parseInt(body.materialCost) : null,
      sekisuiNumber: body.sekisuiNumber || null,
      managerName: body.managerName || null,
      afterManagerName: body.afterManagerName || null,
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
      assignedToId: body.assignedToId || null,
      preferredContactAt: body.preferredContactAt || null,
      preferredVisitAt: body.preferredVisitAt || null,
      moveInDate: body.moveInDate || null,
      receivedAt: body.receivedAt || null,
      parkingInfo: body.parkingInfo || null,
      region: body.region || null,
      clientId: body.clientId || null,
      contactRequired: Boolean(body.contactRequired),
      contactTag: body.contactRequired ? (body.contactTag === "CALLBACK" ? "CALLBACK" : "SCHEDULE") : null,
      afterContactRequired: Boolean(body.afterContactRequired),
      createdById: userId,
      // 自社案件（担当＝作成者）は受注済みで作成
      status: body.assignedToId && body.assignedToId === userId && body.status === "ACCEPTED" ? "ACCEPTED" : "PENDING",
      notifyPartnerAt: new Date(),
      projectPhotos: {
        create: (body.photos || []).map((p: { filename: string; originalName: string }) => ({
          filename: p.filename,
          originalName: p.originalName,
        })),
      },
    },
  });

  // 担当者への通知（自社案件は自分宛なので不要）
  if (body.assignedToId && body.assignedToId !== userId) {
    sendPushToUsers([body.assignedToId], {
      title: "新しい依頼が届きました",
      body: `${body.title}（${body.location}）`,
      url: `/projects/${project.id}`,
    }).catch(() => {});
  }

  return NextResponse.json(project);
}
