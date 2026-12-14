import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { estimateTokens } from "@/lib/gateway";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    conversation_id?: string;
    model_id: string;
    system_prompt?: string;
    user_message: string;
    assistant_message: string;
    reasoning?: string;
    latency_ms?: number;
  };

  if (!body.user_message?.trim() || !body.assistant_message?.trim()) {
    return NextResponse.json({ ok: true });
  }

  const db = getDb();
  const now = new Date().toISOString();
  let convId = body.conversation_id;

  if (!convId) {
    convId = `conv_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
    db.prepare(
      "INSERT INTO conversations (id, user_id, title, model_id, system_prompt, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(convId, user.id, body.user_message.trim().slice(0, 56), body.model_id, body.system_prompt || "", now, now);
  } else {
    db.prepare("UPDATE conversations SET model_id = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(
      body.model_id,
      now,
      convId,
      user.id
    );
  }

  db.prepare(
    "INSERT INTO messages (id, conversation_id, role, content, reasoning, model_id, created_at) VALUES (?, ?, 'user', ?, '', ?, ?)"
  ).run(
    `msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`,
    convId,
    body.user_message,
    body.model_id,
    now
  );

  const promptTokens = estimateTokens(body.user_message);
  const completionTokens = estimateTokens(body.assistant_message);

  db.prepare(
    `INSERT INTO messages (
      id, conversation_id, role, content, reasoning, model_id,
      prompt_tokens, completion_tokens, cost_micros, billed_mode, created_at
    ) VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, 0, 'free_quota', ?)`
  ).run(
    `msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`,
    convId,
    body.assistant_message,
    body.reasoning || "",
    body.model_id,
    promptTokens,
    completionTokens,
    now
  );

  db.prepare(
    `INSERT INTO usage_logs (
      id, user_id, api_key_id, model_id, source, prompt_tokens, completion_tokens,
      total_tokens, cost_micros, billed_mode, latency_ms, status_code, created_at
    ) VALUES (?, ?, NULL, ?, 'playground', ?, ?, ?, 0, 'free_quota', ?, 200, ?)`
  ).run(
    `log_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
    user.id,
    `puter:${body.model_id}`,
    promptTokens,
    completionTokens,
    promptTokens + completionTokens,
    Math.max(1, Math.round(body.latency_ms || 0)),
    now
  );

  return NextResponse.json({ ok: true, conversation_id: convId, prompt_tokens: promptTokens, completion_tokens: completionTokens });
}
