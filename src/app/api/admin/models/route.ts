import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  const db = getDb();
  const models = db.prepare("SELECT * FROM models ORDER BY sort_order ASC, name ASC").all();
  return NextResponse.json({ models });
}

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const body = (await req.json()) as {
    id: string;
    enabled?: boolean;
    tier?: "free" | "paid";
    input_price_per_1m_usd?: number;
    output_price_per_1m_usd?: number;
    upstream_provider?: string;
    upstream_model_id?: string;
  };

  if (!body.id) {
    return NextResponse.json({ error: "Model id is required." }, { status: 400 });
  }

  const db = getDb();
  if (typeof body.enabled === "boolean") {
    db.prepare("UPDATE models SET enabled = ? WHERE id = ?").run(body.enabled ? 1 : 0, body.id);
  }
  if (body.tier === "free" || body.tier === "paid") {
    db.prepare("UPDATE models SET tier = ? WHERE id = ?").run(body.tier, body.id);
  }
  if (typeof body.input_price_per_1m_usd === "number") {
    db.prepare("UPDATE models SET input_price_per_1m_usd = ? WHERE id = ?").run(
      body.input_price_per_1m_usd,
      body.id
    );
  }
  if (typeof body.output_price_per_1m_usd === "number") {
    db.prepare("UPDATE models SET output_price_per_1m_usd = ? WHERE id = ?").run(
      body.output_price_per_1m_usd,
      body.id
    );
  }
  if (body.upstream_provider) {
    db.prepare("UPDATE models SET upstream_provider = ? WHERE id = ?").run(
      body.upstream_provider,
      body.id
    );
  }
  if (body.upstream_model_id) {
    db.prepare("UPDATE models SET upstream_model_id = ? WHERE id = ?").run(
      body.upstream_model_id,
      body.id
    );
  }

  return NextResponse.json({ ok: true });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  const body = (await req.json()) as {
    id: string;
    name: string;
    vendor: string;
    description?: string;
    tier: "free" | "paid";
    type?: "chat" | "reasoning" | "image";
    context_window?: number;
    input_price_per_1m_usd: number;
    output_price_per_1m_usd: number;
    upstream_provider: string;
    upstream_model_id: string;
  };

  if (!body.id || !body.name || !body.vendor) {
    return NextResponse.json({ error: "id, name, and vendor are required." }, { status: 400 });
  }

  const db = getDb();
  db.prepare(
    `INSERT OR REPLACE INTO models (
      id, name, vendor, description, tier, type, context_window,
      capabilities_json, input_price_per_1m_usd, output_price_per_1m_usd,
      token_multiplier, upstream_provider, upstream_model_id, enabled, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, '["streaming","tools"]', ?, ?, 1, ?, ?, 1, 50)`
  ).run(
    body.id.trim(),
    body.name.trim(),
    body.vendor.trim(),
    body.description || "Custom routed AI model.",
    body.tier || "paid",
    body.type || "chat",
    body.context_window || 128000,
    Number(body.input_price_per_1m_usd || 0.5),
    Number(body.output_price_per_1m_usd || 1.5),
    body.upstream_provider || "openrouter",
    body.upstream_model_id || body.id.trim()
  );

  return NextResponse.json({ ok: true }, { status: 201 });
}
