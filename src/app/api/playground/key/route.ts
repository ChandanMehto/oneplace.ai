import { NextResponse } from "next/server";
import { getSessionUser, sanitizeUser } from "@/lib/auth";
import { getDb, type DbUser } from "@/lib/db";
import { testProviderKey } from "@/lib/openrouter";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }

  let body: { api_key?: string; save_platform_wide?: boolean };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const key = (body.api_key || "").trim();
  if (!key) {
    return NextResponse.json({ error: "Please paste a valid OpenRouter API key." }, { status: 400 });
  }

  const test = await testProviderKey({
    provider: "openrouter",
    baseUrl: "https://openrouter.ai/api/v1",
    apiKey: key,
  });

  if (!test.ok) {
    return NextResponse.json({ error: test.details }, { status: 400 });
  }

  const db = getDb();
  const now = new Date().toISOString();
  db.prepare("UPDATE users SET openrouter_api_key = ? WHERE id = ?").run(key, user.id);

  // If admin saves it (or explicitly asks to apply platform-wide as admin), also configure platform OpenRouter
  if (user.role === "admin" && body.save_platform_wide !== false) {
    db.prepare(
      "UPDATE provider_configs SET api_key = ?, enabled = 1, updated_at = ? WHERE provider = 'openrouter'"
    ).run(key, now);
  }

  const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id) as DbUser;
  return NextResponse.json({
    ok: true,
    details: test.details,
    user: sanitizeUser(updated),
  });
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = getDb();
  db.prepare("UPDATE users SET openrouter_api_key = '' WHERE id = ?").run(user.id);
  const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id) as DbUser;
  return NextResponse.json({ ok: true, user: sanitizeUser(updated) });
}
