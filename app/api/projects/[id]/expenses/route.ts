import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// 💰 案件の経費記録（部品代など）
// 追加: 管理者 or 担当協力会社（主担当・共同担当）。削除: 本人の記録 or 管理者

async function canTouch(projectId: string, userId: string, role: string) {
  if (role === "ADMIN") return true;
  const p = await prisma.project.findFirst({
    where: { id: projectId, OR: [{ assignedToId: userId }, { subAssignees: { some: { userId } } }] },
    select: { id: true },
  });
  return !!p;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role: string }).role;
  const userId = (session.user as { id: string }).id;
  const { id } = await params;

  if (!(await canTouch(id, userId, role))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const label = String(body.label || "").trim().slice(0, 100);
  const amount = parseInt(String(body.amount).replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[^0-9]/g, ""), 10);
  if (!label || !Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "内容と金額を入力してください" }, { status: 400 });
  }

  const expense = await prisma.projectExpense.create({
    data: { projectId: id, userId, label, amount },
    include: { user: { select: { id: true, name: true } } },
  });
  return NextResponse.json(expense);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role: string }).role;
  const userId = (session.user as { id: string }).id;
  const { id } = await params;

  const expenseId = req.nextUrl.searchParams.get("expenseId") || "";
  const exp = await prisma.projectExpense.findFirst({ where: { id: expenseId, projectId: id } });
  if (!exp) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (role !== "ADMIN" && exp.userId !== userId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  await prisma.projectExpense.delete({ where: { id: expenseId } });
  return NextResponse.json({ success: true });
}
