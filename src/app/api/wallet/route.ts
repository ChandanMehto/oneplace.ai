import { NextResponse } from "next/server";
import { getSessionUser, sanitizeUser } from "@/lib/auth";
import { getCashfreeConfig } from "@/lib/cashfree";
import { FREE_DAILY_TOKENS, FREE_MONTHLY_TOKENS, RECHARGE_PACKS } from "@/lib/config";
import { getDb } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = getDb();
  const transactions = db
    .prepare("SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 50")
    .all(user.id);

  const orders = db
    .prepare(
      "SELECT order_id, pack_name, pay_amount_inr, credit_micros, status, credited, created_at FROM payment_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 20"
    )
    .all(user.id);

  return NextResponse.json({
    user: sanitizeUser(user),
    limits: {
      free_monthly_tokens: FREE_MONTHLY_TOKENS,
      free_daily_tokens: FREE_DAILY_TOKENS,
    },
    packs: RECHARGE_PACKS,
    cashfree_enabled: getCashfreeConfig().configured,
    cashfree_mode: getCashfreeConfig().env,
    transactions,
    orders,
  });
}
