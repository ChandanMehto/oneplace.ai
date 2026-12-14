import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser, sanitizeUser } from "@/lib/auth";
import { getDb, type DbUser } from "@/lib/db";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }

  const body = (await req.json()) as { code?: string };
  const code = (body.code || "").trim().toUpperCase();
  if (!code) {
    return NextResponse.json({ error: "Enter a promo code." }, { status: 400 });
  }

  const db = getDb();
  const promo = db
    .prepare("SELECT * FROM promo_codes WHERE code = ?")
    .get(code) as { code: string; bonus_micros: number; max_uses: number; used_count: number } | undefined;

  if (!promo || promo.used_count >= promo.max_uses) {
    return NextResponse.json({ error: "Invalid or expired promo code." }, { status: 404 });
  }

  const already = db
    .prepare("SELECT id FROM promo_redemptions WHERE user_id = ? AND code = ?")
    .get(user.id, code);
  if (already) {
    return NextResponse.json({ error: "You have already redeemed this promo code." }, { status: 409 });
  }

  const now = new Date().toISOString();
  const redemptionId = `red_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const txId = `tx_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;

  db.prepare("INSERT INTO promo_redemptions (id, user_id, code, redeemed_at) VALUES (?, ?, ?, ?)").run(
    redemptionId,
    user.id,
    code,
    now
  );
  db.prepare("UPDATE promo_codes SET used_count = used_count + 1 WHERE code = ?").run(code);
  db.prepare("UPDATE users SET wallet_balance_micros = wallet_balance_micros + ? WHERE id = ?").run(
    promo.bonus_micros,
    user.id
  );
  db.prepare(
    `INSERT INTO transactions (id, user_id, type, amount_micros, currency, payment_method, pack_name, status, reference, created_at)
     VALUES (?, ?, 'promo', ?, 'USD', 'promo', ?, 'completed', ?, ?)`
  ).run(txId, user.id, promo.bonus_micros, `Promo ${code}`, code, now);

  const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id) as DbUser;
  return NextResponse.json({
    ok: true,
    bonus_micros: promo.bonus_micros,
    user: sanitizeUser(updated),
  });
}
