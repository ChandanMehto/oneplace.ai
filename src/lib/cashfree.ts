import crypto from "node:crypto";
import { MICROS_PER_USD, RECHARGE_PACKS, USD_TO_INR } from "./config";
import { getDb, type DbUser } from "./db";

export interface DbPaymentOrder {
  order_id: string;
  user_id: string;
  cf_order_id: string | null;
  payment_session_id: string | null;
  pack_id: string | null;
  pack_name: string;
  pay_amount_inr: number;
  credit_micros: number;
  currency: string;
  status: "CREATED" | "PAID" | "FAILED" | "EXPIRED";
  cf_payment_id: string | null;
  payment_method: string | null;
  credited: number;
  created_at: string;
  updated_at: string;
}

const CASHFREE_API_VERSION = "2023-08-01";

export function getCashfreeConfig() {
  const appId = (process.env.CASHFREE_APP_ID || "").trim();
  const secretKey = (process.env.CASHFREE_SECRET_KEY || "").trim();
  const env = (process.env.CASHFREE_ENV || "production").toLowerCase() === "sandbox"
    ? "sandbox"
    : "production";
  const baseUrl =
    env === "sandbox" ? "https://sandbox.cashfree.com/pg" : "https://api.cashfree.com/pg";

  return {
    configured: Boolean(appId && secretKey),
    appId,
    secretKey,
    env: env as "sandbox" | "production",
    baseUrl,
  };
}

export function resolveRechargePackage(params: {
  packId?: string;
  customAmountUsd?: number;
  customAmountInr?: number;
}): {
  packId: string | null;
  packName: string;
  payAmountInr: number;
  creditMicros: number;
} {
  if (params.packId) {
    const pack = RECHARGE_PACKS.find((p) => p.id === params.packId);
    if (!pack) {
      throw new Error("Invalid recharge pack selected.");
    }
    const payAmountInr = Math.max(1, Math.round(pack.priceUsd * USD_TO_INR * 100) / 100);
    const creditMicros = Math.round(pack.creditUsd * MICROS_PER_USD);
    return {
      packId: pack.id,
      packName: `${pack.name} (₹${Math.round(payAmountInr)})`,
      payAmountInr,
      creditMicros,
    };
  }

  if (params.customAmountInr !== undefined && params.customAmountInr > 0) {
    const inr = Number(params.customAmountInr);
    if (!Number.isFinite(inr) || inr < 49 || inr > 50000) {
      throw new Error("Custom INR recharge must be between ₹49 and ₹50,000.");
    }
    const payAmountInr = Math.round(inr * 100) / 100;
    const creditMicros = Math.round((payAmountInr / USD_TO_INR) * MICROS_PER_USD);
    return {
      packId: null,
      packName: `Custom Recharge (₹${payAmountInr})`,
      payAmountInr,
      creditMicros,
    };
  }

  const customUsd = Number(params.customAmountUsd || 0);
  if (!Number.isFinite(customUsd) || customUsd < 0.5 || customUsd > 500) {
    throw new Error("Custom recharge amount must be between $0.50 (₹49) and $500.00.");
  }
  const roundedUsd = Math.round(customUsd * 100) / 100;
  const payAmountInr = Math.max(1, Math.round(roundedUsd * USD_TO_INR * 100) / 100);
  return {
    packId: null,
    packName: `Custom Micro Recharge (₹${Math.round(payAmountInr)})`,
    payAmountInr,
    creditMicros: Math.round(roundedUsd * MICROS_PER_USD),
  };
}

export function sanitizeIndianPhone(input?: string): string {
  const digits = (input || "").replace(/\D/g, "");
  // Strip leading 91 if 12 digits, or 0 if 11 digits
  const ten =
    digits.length === 12 && digits.startsWith("91")
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith("0")
        ? digits.slice(1)
        : digits;
  if (/^[6-9]\d{9}$/.test(ten)) return ten;
  throw new Error("Please enter a valid 10-digit mobile number for Cashfree checkout.");
}

export async function createCashfreeOrder(params: {
  user: DbUser;
  packId?: string;
  customAmountUsd?: number;
  customAmountInr?: number;
  customerPhone: string;
  appOrigin?: string;
}): Promise<{
  order: DbPaymentOrder;
  paymentSessionId: string;
  mode: "sandbox" | "production";
}> {
  const cfg = getCashfreeConfig();
  if (!cfg.configured) {
    throw new Error("Cashfree payment gateway credentials are not configured on the server.");
  }

  const phone = sanitizeIndianPhone(params.customerPhone);
  const pkg = resolveRechargePackage({
    packId: params.packId,
    customAmountUsd: params.customAmountUsd,
    customAmountInr: params.customAmountInr,
  });

  const orderId = `cf_${Date.now()}_${crypto.randomBytes(5).toString("hex")}`;
  const orderMeta: Record<string, string> = {};
  const publicOrigin = (process.env.APP_URL || params.appOrigin || "").trim();
  if (publicOrigin.startsWith("https://")) {
    orderMeta.return_url = `${publicOrigin.replace(/\/$/, "")}/wallet?order_id={order_id}`;
    orderMeta.notify_url = `${publicOrigin.replace(/\/$/, "")}/api/payments/cashfree/webhook`;
  }

  const payload: Record<string, unknown> = {
    order_id: orderId,
    order_amount: pkg.payAmountInr,
    order_currency: "INR",
    customer_details: {
      customer_id: params.user.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48),
      customer_name: params.user.name.slice(0, 80) || "OmniModel User",
      customer_email: params.user.email,
      customer_phone: phone,
    },
    order_note: pkg.packName,
    ...(Object.keys(orderMeta).length > 0 ? { order_meta: orderMeta } : {}),
  };

  const res = await fetch(`${cfg.baseUrl}/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-version": CASHFREE_API_VERSION,
      "x-client-id": cfg.appId,
      "x-client-secret": cfg.secretKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  const rawText = await res.text();
  let cfData: {
    cf_order_id?: string | number;
    payment_session_id?: string;
    order_status?: string;
    message?: string;
  } = {};
  try {
    cfData = JSON.parse(rawText);
  } catch {
    // non-json error
  }

  if (!res.ok || !cfData.payment_session_id) {
    throw new Error(cfData.message || `Cashfree order creation failed (HTTP ${res.status}).`);
  }

  const now = new Date().toISOString();
  const db = getDb();
  const cfOrderId = cfData.cf_order_id !== undefined ? String(cfData.cf_order_id) : null;

  db.prepare(
    `INSERT INTO payment_orders (
      order_id, user_id, cf_order_id, payment_session_id, pack_id, pack_name,
      pay_amount_inr, credit_micros, currency, status, credited, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'INR', 'CREATED', 0, ?, ?)`
  ).run(
    orderId,
    params.user.id,
    cfOrderId,
    cfData.payment_session_id,
    pkg.packId,
    pkg.packName,
    pkg.payAmountInr,
    pkg.creditMicros,
    now,
    now
  );

  const saved = db
    .prepare("SELECT * FROM payment_orders WHERE order_id = ?")
    .get(orderId) as DbPaymentOrder;

  return {
    order: saved,
    paymentSessionId: cfData.payment_session_id,
    mode: cfg.env,
  };
}

export function verifyCashfreeWebhookSignature(params: {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
}): boolean {
  const cfg = getCashfreeConfig();
  if (!cfg.configured || !params.timestamp || !params.signature) return false;

  // Reject stale webhook replays older than 15 minutes when timestamp is numeric/epoch-ms or epoch-s
  const tsNum = Number(params.timestamp);
  if (Number.isFinite(tsNum) && tsNum > 0) {
    const tsMs = tsNum < 1e12 ? tsNum * 1000 : tsNum;
    if (Math.abs(Date.now() - tsMs) > 15 * 60 * 1000) {
      return false;
    }
  }

  const computed = crypto
    .createHmac("sha256", cfg.secretKey)
    .update(params.timestamp + params.rawBody)
    .digest("base64");

  const a = Buffer.from(computed);
  const b = Buffer.from(params.signature.trim());
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function fetchCashfreeOrderFromApi(orderId: string): Promise<{
  order_id: string;
  cf_order_id?: string | number;
  order_status: string;
  order_amount: number;
  order_currency: string;
}> {
  const cfg = getCashfreeConfig();
  if (!cfg.configured) {
    throw new Error("Cashfree credentials not configured.");
  }

  const res = await fetch(`${cfg.baseUrl}/orders/${encodeURIComponent(orderId)}`, {
    method: "GET",
    headers: {
      "x-api-version": CASHFREE_API_VERSION,
      "x-client-id": cfg.appId,
      "x-client-secret": cfg.secretKey,
    },
    signal: AbortSignal.timeout(12_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Cashfree verification failed (HTTP ${res.status}): ${errText.slice(0, 160)}`);
  }

  return res.json();
}

/**
 * Atomically settles a verified PAID Cashfree order and credits the user's wallet exactly once.
 * Concurrent calls from /verify and /webhook cannot double-credit because `credited = 0` is guarded.
 */
export async function verifyAndSettleCashfreeOrder(params: {
  orderId: string;
  expectedUserId?: string;
  cfPaymentId?: string | null;
  paymentMethod?: string | null;
}): Promise<{
  status: "PAID" | "PENDING" | "FAILED" | "EXPIRED";
  creditedNow: boolean;
  order: DbPaymentOrder;
}> {
  const db = getDb();
  const local = db
    .prepare("SELECT * FROM payment_orders WHERE order_id = ?")
    .get(params.orderId) as DbPaymentOrder | undefined;

  if (!local) {
    throw new Error("Payment order not found.");
  }
  if (params.expectedUserId && local.user_id !== params.expectedUserId) {
    throw new Error("Order does not belong to the signed-in account.");
  }
  if (local.credited === 1 && local.status === "PAID") {
    return { status: "PAID", creditedNow: false, order: local };
  }

  const remote = await fetchCashfreeOrderFromApi(params.orderId);
  const now = new Date().toISOString();

  if (remote.order_status !== "PAID") {
    const nextStatus =
      remote.order_status === "EXPIRED"
        ? "EXPIRED"
        : remote.order_status === "TERMINATED" || remote.order_status === "CANCELLED"
          ? "FAILED"
          : "CREATED";
    db.prepare("UPDATE payment_orders SET status = ?, updated_at = ? WHERE order_id = ?").run(
      nextStatus,
      now,
      params.orderId
    );
    const updated = db
      .prepare("SELECT * FROM payment_orders WHERE order_id = ?")
      .get(params.orderId) as DbPaymentOrder;
    return {
      status: nextStatus === "CREATED" ? "PENDING" : (nextStatus as "FAILED" | "EXPIRED"),
      creditedNow: false,
      order: updated,
    };
  }

  // Strict server-side amount & currency verification
  if (
    remote.order_currency !== local.currency ||
    Number(remote.order_amount) + 0.01 < local.pay_amount_inr
  ) {
    throw new Error("Paid amount or currency mismatch detected during verification.");
  }

  let creditedNow = false;
  db.exec("BEGIN IMMEDIATE");
  try {
    const updateRes = db
      .prepare(
        `UPDATE payment_orders
         SET status = 'PAID',
             credited = 1,
             cf_payment_id = COALESCE(?, cf_payment_id),
             payment_method = COALESCE(?, payment_method),
             updated_at = ?
         WHERE order_id = ? AND credited = 0`
      )
      .run(params.cfPaymentId ?? null, params.paymentMethod ?? "cashfree", now, params.orderId);

    if (Number(updateRes.changes) === 1) {
      db.prepare(
        "UPDATE users SET wallet_balance_micros = wallet_balance_micros + ? WHERE id = ?"
      ).run(local.credit_micros, local.user_id);

      const txId = `tx_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
      db.prepare(
        `INSERT INTO transactions (id, user_id, type, amount_micros, currency, payment_method, pack_name, status, reference, created_at)
         VALUES (?, ?, 'topup', ?, ?, 'cashfree', ?, 'completed', ?, ?)`
      ).run(
        txId,
        local.user_id,
        local.credit_micros,
        local.currency,
        local.pack_name,
        params.cfPaymentId || params.orderId,
        now
      );
      creditedNow = true;
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  const finalOrder = db
    .prepare("SELECT * FROM payment_orders WHERE order_id = ?")
    .get(params.orderId) as DbPaymentOrder;

  return {
    status: "PAID",
    creditedNow,
    order: finalOrder,
  };
}
