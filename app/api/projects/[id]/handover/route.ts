import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendPushToUsers } from "@/lib/push";
import { syncProjectToGoogle } from "@/lib/googleCalendar";

// 🔁 案件の引き継ぎ（管理者のみ）
// 担当を付け替え、申し送りメモを残す。これまでの報告・写真・経費はそのまま残る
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

  const project = await prisma.project.findUnique({
    where: { id },
    select: { title: true, assignedToId: true, assignedTo: { select: { name: true, companyName: true } } },
  });
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (project.assignedToId === toId) return NextResponse.json({ error: "すでにその担当者の案件です" }, { status: 400 });

  const to = await prisma.user.findUnique({ where: { id: toId }, select: { name: true, companyName: true, role: true } });
  if (!to) return NextResponse.json({ error: "引き継ぎ先が見つかりません" }, { status: 400 });

  const fromName = project.assignedTo ? (project.assignedTo.companyName || project.assignedTo.name) : "未割り当て";
  const toName = to.companyName || to.name;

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
        body: project.title || "引き継ぎ案件",
        url: `/projects/${id}`,
      });
    } catch { /* 通知失敗は無視 */ }
  }

  await syncProjectToGoogle(id).catch(() => {});
  return NextResponse.json({ success: true });
}
