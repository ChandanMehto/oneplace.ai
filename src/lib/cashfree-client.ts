"use client";

import { load } from "@cashfreepayments/cashfree-js";

export interface CashfreeCheckoutResult {
  paid: boolean;
  status: "PAID" | "PENDING" | "FAILED" | "EXPIRED";
  orderId: string;
  message: string;
}

export async function runCashfreeCheckout(params: {
  packId?: string;
  customAmountUsd?: number;
  customAmountInr?: number;
  customerPhone: string;
}): Promise<CashfreeCheckoutResult> {
  const createRes = await fetch("/api/payments/cashfree/create-order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      pack_id: params.packId,
      custom_amount_usd: params.customAmountUsd,
      custom_amount_inr: params.customAmountInr,
      customer_phone: params.customerPhone,
    }),
  });

  const createData = (await createRes.json()) as {
    ok?: boolean;
    error?: string;
    order_id?: string;
    payment_session_id?: string;
    mode?: "sandbox" | "production";
  };

  if (!createRes.ok || !createData.payment_session_id || !createData.order_id) {
    throw new Error(createData.error || "Could not start Cashfree checkout.");
  }

  const cashfree = await load({ mode: createData.mode || "production" });
  if (!cashfree) {
    throw new Error("Failed to load Cashfree payment SDK.");
  }

  const result = await cashfree.checkout({
    paymentSessionId: createData.payment_session_id,
    redirectTarget: "_modal",
  });

  if (result?.error) {
    // Still verify server-side in case payment actually went through before modal error
    const verifyRes = await fetch("/api/payments/cashfree/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_id: createData.order_id }),
    });
    const verifyData = (await verifyRes.json().catch(() => ({}))) as {
      status?: "PAID" | "PENDING" | "FAILED" | "EXPIRED";
    };
    if (verifyData.status === "PAID") {
      return {
        paid: true,
        status: "PAID",
        orderId: createData.order_id,
        message: `Payment verified and credited! Order: ${createData.order_id}`,
      };
    }
    throw new Error(result.error.message || "Payment cancelled or failed.");
  }

  const verifyRes = await fetch("/api/payments/cashfree/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ order_id: createData.order_id }),
  });

  const verifyData = (await verifyRes.json()) as {
    status?: "PAID" | "PENDING" | "FAILED" | "EXPIRED";
    error?: string;
  };

  if (!verifyRes.ok && verifyData.error) {
    throw new Error(verifyData.error);
  }

  if (verifyData.status === "PAID") {
    return {
      paid: true,
      status: "PAID",
      orderId: createData.order_id,
      message: `Payment successful! Order ${createData.order_id} credited to your wallet.`,
    };
  }

  return {
    paid: false,
    status: verifyData.status || "PENDING",
    orderId: createData.order_id,
    message: `Order ${createData.order_id} is ${verifyData.status || "PENDING"}. If you completed payment, click Verify in Wallet.`,
  };
}
