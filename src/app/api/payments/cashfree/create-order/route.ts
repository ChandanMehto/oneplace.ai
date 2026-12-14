import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { createCashfreeOrder } from "@/lib/cashfree";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in to recharge your wallet." }, { status: 401 });
  }

  const rl = checkRateLimit(`cf_order:${user.id}`, 12);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many payment attempts. Please wait ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: {
    pack_id?: string;
    custom_amount_usd?: number;
    custom_amount_inr?: number;
    customer_phone?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  try {
    const origin = req.headers.get("origin") || undefined;
    const { order, paymentSessionId, mode } = await createCashfreeOrder({
      user,
      packId: body.pack_id,
      customAmountUsd: body.custom_amount_usd,
      customAmountInr: body.custom_amount_inr,
      customerPhone: body.customer_phone || "",
      appOrigin: origin,
    });

    return NextResponse.json({
      ok: true,
      order_id: order.order_id,
      payment_session_id: paymentSessionId,
      mode,
      pay_amount_inr: order.pay_amount_inr,
      credit_micros: order.credit_micros,
      pack_name: order.pack_name,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not initialize Cashfree checkout.";
    const status = msg.includes("valid 10-digit") || msg.includes("Invalid") || msg.includes("Custom")
      ? 400
      : 502;
    return NextResponse.json({ error: msg }, { status });
  }
}
