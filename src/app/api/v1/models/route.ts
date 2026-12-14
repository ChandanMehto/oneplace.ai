import { connection, NextResponse } from "next/server";
import { getDb, type DbModel } from "@/lib/db";
import { ensureOpenRouterCatalog } from "@/lib/openrouter";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key, anthropic-api-key, x-goog-api-key",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  await connection();
  await ensureOpenRouterCatalog();
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM models WHERE enabled = 1 ORDER BY sort_order ASC")
    .all() as unknown as DbModel[];

  const data = rows.map((m) => ({
    id: m.id,
    object: "model",
    created: 1764000000,
    owned_by: m.vendor,
    name: m.name,
    description: m.description,
    tier: m.tier,
    type: m.type,
    context_window: m.context_window,
    capabilities: JSON.parse(m.capabilities_json) as string[],
    pricing: {
      input_per_1m_usd: m.input_price_per_1m_usd,
      output_per_1m_usd: m.output_price_per_1m_usd,
      input_per_1k: Number((m.input_price_per_1m_usd / 1000).toFixed(6)),
      output_per_1k: Number((m.output_price_per_1m_usd / 1000).toFixed(6)),
    },
  }));

  return NextResponse.json({ object: "list", data }, { headers: CORS_HEADERS });
}
