import { NextResponse } from "next/server";
import { verifyAndSettleCashfreeOrder, verifyCashfreeWebhookSignature } from "@/lib/cashfree";
import { getDb } from "@/lib/db";

interface CashfreeWebhookPayload {
  type?: string;
  data?: {
    order?: {
      order_id?: string;
      order_amount?: number;
      order_currency?: string;
    };
    payment?: {
      cf_payment_id?: string | number;
      payment_status?: string;
      payment_group?: string;
    };
  };
}

export async function POST(req: Request) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-webhook-signature");
  const timestamp = req.headers.get("x-webhook-timestamp");

  if (!verifyCashfreeWebhookSignature({ rawBody, timestamp, signature })) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let payload: CashfreeWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as CashfreeWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Malformed JSON webhook body." }, { status: 400 });
  }

  const orderId = payload.data?.order?.order_id;
  if (!orderId) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const eventType = payload.type || "";
  const paymentStatus = payload.data?.payment?.payment_status || "";
  const cfPaymentId =
    payload.data?.payment?.cf_payment_id !== undefined
      ? String(payload.data.payment.cf_payment_id)
      : null;
  const paymentMethod = payload.data?.payment?.payment_group || "cashfree";

  if (eventType === "PAYMENT_SUCCESS_WEBHOOK" || paymentStatus === "SUCCESS") {
    try {
      await verifyAndSettleCashfreeOrder({
        orderId,
        cfPaymentId,
        paymentMethod,
      });
      return NextResponse.json({ ok: true, settled: true });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Settlement error" },
        { status: 500 }
      );
    }
  }

  if (eventType === "PAYMENT_FAILED_WEBHOOK" || eventType === "PAYMENT_USER_DROPPED_WEBHOOK") {
    const db = getDb();
    db.prepare(
      "UPDATE payment_orders SET status = 'FAILED', updated_at = ? WHERE order_id = ? AND credited = 0"
    ).run(new Date().toISOString(), orderId);
  }

  return NextResponse.json({ ok: true });
}
