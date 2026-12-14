import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { MICROS_PER_USD } from "@/lib/config";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = getDb();
  const logs = db
    .prepare(
      "SELECT id, model_id, source, prompt_tokens, completion_tokens, total_tokens, cost_micros, billed_mode, latency_ms, status_code, created_at FROM usage_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 1000"
    )
    .all(user.id) as Array<{
    id: string;
    model_id: string;
    source: string;
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    cost_micros: number;
    billed_mode: string;
    latency_ms: number;
    status_code: number;
    created_at: string;
  }>;

  const header = "id,timestamp,model_id,source,prompt_tokens,completion_tokens,total_tokens,cost_usd,billing_mode,latency_ms,status_code";
  const rows = logs.map((r) =>
    [
      r.id,
      r.created_at,
      r.model_id,
      r.source,
      r.prompt_tokens,
      r.completion_tokens,
      r.total_tokens,
      (r.cost_micros / MICROS_PER_USD).toFixed(6),
      r.billed_mode,
      r.latency_ms,
      r.status_code,
    ].join(",")
  );

  return new Response([header, ...rows].join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="omnimodel-usage.csv"',
    },
  });
}
