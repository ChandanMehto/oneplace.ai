import { connection, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb, type DbModel } from "@/lib/db";
import { resolveUpstreamConfig } from "@/lib/gateway";
import { ensureOpenRouterCatalog } from "@/lib/openrouter";

export async function GET() {
  await connection();
  await ensureOpenRouterCatalog();
  const user = await getSessionUser().catch(() => null);
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM models WHERE enabled = 1 ORDER BY sort_order ASC, name ASC")
    .all() as unknown as DbModel[];

  const models = rows.map((m) => {
    const route = resolveUpstreamConfig(m, user?.openrouter_api_key);
    return {
      ...m,
      capabilities: JSON.parse(m.capabilities_json) as string[],
      routing_mode: route.mode,
      routing_provider:
        route.mode === "configured"
          ? route.provider?.provider || "openrouter"
          : route.mode === "public_relay"
            ? "public-chatgpt-relay"
            : "key_required",
      target_model_id: route.targetModelId,
    };
  });

  return NextResponse.json({ models });
}
