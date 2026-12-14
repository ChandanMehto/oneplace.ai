import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { MICROS_PER_USD } from "@/lib/config";
import { getDb } from "@/lib/db";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const body = (await req.json()) as { active?: boolean; spend_limit_usd?: number | null };
  const db = getDb();

  if (typeof body.active === "boolean") {
    db.prepare("UPDATE api_keys SET active = ? WHERE id = ? AND user_id = ?").run(
      body.active ? 1 : 0,
      id,
      user.id
    );
  }
  if (body.spend_limit_usd !== undefined) {
    const micros =
      body.spend_limit_usd && Number(body.spend_limit_usd) > 0
        ? Math.round(Number(body.spend_limit_usd) * MICROS_PER_USD)
        : null;
    db.prepare("UPDATE api_keys SET spend_limit_micros = ? WHERE id = ? AND user_id = ?").run(
      micros,
      id,
      user.id
    );
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const db = getDb();
  db.prepare("DELETE FROM api_keys WHERE id = ? AND user_id = ?").run(id, user.id);
  return NextResponse.json({ ok: true });
}
