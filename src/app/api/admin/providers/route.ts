import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb, type DbProviderConfig } from "@/lib/db";

function maskKey(key: string): string {
  if (!key) return "";
  if (key.length <= 8) return "••••";
  return `${key.slice(0, 6)}••••${key.slice(-4)}`;
}

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  const db = getDb();
  const rows = db.prepare("SELECT * FROM provider_configs ORDER BY provider ASC").all() as unknown as DbProviderConfig[];
  const providers = rows.map((p) => ({
    provider: p.provider,
    label: p.label,
    base_url: p.base_url,
    has_key: Boolean(p.api_key && p.api_key.trim().length > 0),
    masked_key: maskKey(p.api_key),
    enabled: Boolean(p.enabled),
    updated_at: p.updated_at,
  }));
  return NextResponse.json({ providers });
}

export async function PUT(req: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  const body = (await req.json()) as {
    provider: string;
    base_url?: string;
    api_key?: string;
    enabled?: boolean;
  };
  if (!body.provider) {
    return NextResponse.json({ error: "provider is required." }, { status: 400 });
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM provider_configs WHERE provider = ?")
    .get(body.provider) as DbProviderConfig | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Unknown provider." }, { status: 404 });
  }

  const now = new Date().toISOString();
  const nextBaseUrl = body.base_url !== undefined ? body.base_url.trim() : existing.base_url;
  const nextKey = body.api_key !== undefined ? body.api_key.trim() : existing.api_key;
  const nextEnabled = body.enabled !== undefined ? (body.enabled ? 1 : 0) : existing.enabled;

  db.prepare(
    "UPDATE provider_configs SET base_url = ?, api_key = ?, enabled = ?, updated_at = ? WHERE provider = ?"
  ).run(nextBaseUrl, nextKey, nextEnabled, now, body.provider);

  return NextResponse.json({ ok: true });
}
