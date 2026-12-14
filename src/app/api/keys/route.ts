import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { generateApiKey, getSessionUser } from "@/lib/auth";
import { API_KEY_PREFIX, MICROS_PER_USD } from "@/lib/config";
import { getDb } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = getDb();
  const keys = db
    .prepare(
      "SELECT id, name, key_prefix, scopes, spend_limit_micros, spent_micros, active, last_used_at, created_at FROM api_keys WHERE user_id = ? ORDER BY created_at DESC"
    )
    .all(user.id);
  return NextResponse.json({ keys });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const count = (
    db.prepare("SELECT COUNT(*) as cnt FROM api_keys WHERE user_id = ? AND active = 1").get(user.id) as {
      cnt: number;
    }
  ).cnt;
  if (count >= 20) {
    return NextResponse.json({ error: "Maximum of 20 active API keys reached." }, { status: 400 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    scopes?: string;
    spend_limit_usd?: number | null;
  };

  const name = (body.name || "API Key").trim().slice(0, 60);
  const scopes = (body.scopes || "inference,models:read").trim();
  const spendLimitMicros =
    body.spend_limit_usd && Number(body.spend_limit_usd) > 0
      ? Math.round(Number(body.spend_limit_usd) * MICROS_PER_USD)
      : null;

  const { raw, prefix, hash } = generateApiKey(API_KEY_PREFIX);
  const id = `key_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO api_keys (id, user_id, name, key_prefix, key_hash, scopes, spend_limit_micros, spent_micros, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`
  ).run(id, user.id, name, prefix, hash, scopes, spendLimitMicros, now);

  return NextResponse.json(
    {
      api_key: {
        id,
        name,
        key_prefix: prefix,
        raw_key: raw, // shown once on creation
        scopes,
        spend_limit_micros: spendLimitMicros,
        spent_micros: 0,
        active: 1,
        created_at: now,
      },
    },
    { status: 201 }
  );
}
