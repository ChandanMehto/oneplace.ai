import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser, sanitizeUser } from "@/lib/auth";
import { getCashfreeConfig } from "@/lib/cashfree";
import { MICROS_PER_USD, RECHARGE_PACKS } from "@/lib/config";
import { getDb, type DbUser } from "@/lib/db";

export async function POST(req: Request) {
  if (getCashfreeConfig().configured) {
    return NextResponse.json(
      { error: "Direct unverified top-ups are disabled when Cashfree gateway is active. Complete checkout via Cashfree." },
      { status: 403 }
    );
  }

  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in to top up your wallet." }, { status: 401 });
  }

  const body = (await req.json()) as {
    pack_id?: string;
    custom_amount_usd?: number;
    payment_method?: "upi" | "card" | "usdt";
    currency?: "USD" | "INR";
  };

  let creditUsd = 0;
  let packName = "";

  if (body.pack_id) {
    const pack = RECHARGE_PACKS.find((p) => p.id === body.pack_id);
    if (!pack) {
      return NextResponse.json({ error: "Invalid recharge pack." }, { status: 400 });
    }
    creditUsd = pack.creditUsd;
    packName = `${pack.name} ($${pack.priceUsd.toFixed(2)})`;
  } else {
    const custom = Number(body.custom_amount_usd || 0);
    if (!Number.isFinite(custom) || custom < 0.5 || custom > 500) {
      return NextResponse.json(
        { error: "Custom top-up must be between $0.50 and $500.00." },
        { status: 400 }
      );
    }
    creditUsd = Math.round(custom * 100) / 100;
    packName = `Custom Micro Top-Up ($${creditUsd.toFixed(2)})`;
  }

  const method = body.payment_method || "upi";
  const currency = body.currency || (method === "upi" ? "INR" : "USD");
  const creditMicros = Math.round(creditUsd * MICROS_PER_USD);
  const now = new Date().toISOString();
  const txId = `tx_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  const refPrefix = method === "upi" ? "UPI" : method === "usdt" ? "BEP20" : "CARD";
  const reference = `${refPrefix}-${Math.floor(1000000000 + Math.random() * 9000000000)}`;

  const db = getDb();
  db.prepare(
    "UPDATE users SET wallet_balance_micros = wallet_balance_micros + ? WHERE id = ?"
  ).run(creditMicros, user.id);

  db.prepare(
    `INSERT INTO transactions (id, user_id, type, amount_micros, currency, payment_method, pack_name, status, reference, created_at)
     VALUES (?, ?, 'topup', ?, ?, ?, ?, 'completed', ?, ?)`
  ).run(txId, user.id, creditMicros, currency, method, packName, reference, now);

  const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id) as DbUser;

  return NextResponse.json({
    ok: true,
    user: sanitizeUser(updated),
    transaction: {
      id: txId,
      type: "topup",
      amount_micros: creditMicros,
      currency,
      payment_method: method,
      pack_name: packName,
      status: "completed",
      reference,
      created_at: now,
    },
  });
}
