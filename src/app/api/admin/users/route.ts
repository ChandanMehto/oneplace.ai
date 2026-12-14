import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { MICROS_PER_USD } from "@/lib/config";
import { getDb } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  const db = getDb();
  const users = db
    .prepare(
      "SELECT id, email, name, role, wallet_balance_micros, free_tokens_used_month, free_tokens_used_today, created_at FROM users ORDER BY created_at DESC"
    )
    .all();

  const stats = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM users) as total_users,
        (SELECT COALESCE(SUM(amount_micros), 0) FROM transactions WHERE type = 'topup') as total_topups_micros,
        (SELECT COALESCE(SUM(total_tokens), 0) FROM usage_logs) as total_tokens,
        (SELECT COUNT(*) FROM usage_logs) as total_requests`
    )
    .get();

  const recentTransactions = db
    .prepare(
      `SELECT t.*, u.email as user_email
       FROM transactions t
       JOIN users u ON u.id = t.user_id
       ORDER BY t.created_at DESC LIMIT 30`
    )
    .all();

  return NextResponse.json({ users, stats, recentTransactions });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  const body = (await req.json()) as { user_id: string; credit_usd: number; note?: string };
  if (!body.user_id || !Number.isFinite(Number(body.credit_usd)) || Number(body.credit_usd) <= 0) {
    return NextResponse.json({ error: "Valid user_id and positive credit_usd required." }, { status: 400 });
  }
  const micros = Math.round(Number(body.credit_usd) * MICROS_PER_USD);
  const db = getDb();
  db.prepare("UPDATE users SET wallet_balance_micros = wallet_balance_micros + ? WHERE id = ?").run(
    micros,
    body.user_id
  );
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO transactions (id, user_id, type, amount_micros, currency, payment_method, pack_name, status, reference, created_at)
     VALUES (?, ?, 'admin_grant', ?, 'USD', 'admin', ?, 'completed', ?, ?)`
  ).run(
    `tx_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`,
    body.user_id,
    micros,
    body.note?.trim() || "Admin Credit Grant",
    `ADMIN-${Date.now()}`,
    now
  );
  return NextResponse.json({ ok: true });
}
