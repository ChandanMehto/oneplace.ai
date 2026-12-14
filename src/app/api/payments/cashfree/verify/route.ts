import { NextResponse } from "next/server";
import { getSessionUser, sanitizeUser } from "@/lib/auth";
import { verifyAndSettleCashfreeOrder } from "@/lib/cashfree";
import { getDb, type DbUser } from "@/lib/db";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { order_id?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const orderId = (body.order_id || "").trim();
  if (!orderId) {
    return NextResponse.json({ error: "order_id is required." }, { status: 400 });
  }

  try {
    const result = await verifyAndSettleCashfreeOrder({
      orderId,
      expectedUserId: user.id,
    });

    const db = getDb();
    const updatedUser = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id) as DbUser;

    return NextResponse.json({
      ok: result.status === "PAID",
      status: result.status,
      credited_now: result.creditedNow,
      order: result.order,
      user: sanitizeUser(updatedUser),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Verification failed.";
    const status = msg.includes("not found") ? 404 : msg.includes("belong") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
