import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = getDb();

  const summary = db
    .prepare(
      `SELECT
        COUNT(*) as total_requests,
        COALESCE(SUM(total_tokens), 0) as total_tokens,
        COALESCE(SUM(cost_micros), 0) as total_cost_micros,
        COALESCE(AVG(latency_ms), 0) as avg_latency_ms
      FROM usage_logs WHERE user_id = ?`
    )
    .get(user.id);

  const byModel = db
    .prepare(
      `SELECT
        model_id,
        COUNT(*) as requests,
        COALESCE(SUM(total_tokens), 0) as tokens,
        COALESCE(SUM(cost_micros), 0) as cost_micros
      FROM usage_logs
      WHERE user_id = ?
      GROUP BY model_id
      ORDER BY tokens DESC
      LIMIT 12`
    )
    .all(user.id);

  const logs = db
    .prepare(
      `SELECT id, api_key_id, model_id, source, prompt_tokens, completion_tokens, total_tokens, cost_micros, billed_mode, latency_ms, status_code, created_at
       FROM usage_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`
    )
    .all(user.id);

  return NextResponse.json({ summary, byModel, logs });
}
