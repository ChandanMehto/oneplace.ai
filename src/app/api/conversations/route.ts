import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = getDb();
  const conversations = db
    .prepare(
      "SELECT id, title, model_id, system_prompt, updated_at, created_at FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50"
    )
    .all(user.id);

  return NextResponse.json({ conversations });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    title?: string;
    model_id?: string;
    system_prompt?: string;
  };
  const db = getDb();
  const id = `conv_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  const now = new Date().toISOString();
  const title = (body.title || "New Chat").trim().slice(0, 80);
  const modelId = body.model_id || "gemini-2.5-flash";
  const systemPrompt = body.system_prompt || "You are a helpful, accurate AI assistant.";

  db.prepare(
    "INSERT INTO conversations (id, user_id, title, model_id, system_prompt, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(id, user.id, title, modelId, systemPrompt, now, now);

  return NextResponse.json(
    { conversation: { id, title, model_id: modelId, system_prompt: systemPrompt, updated_at: now, created_at: now } },
    { status: 201 }
  );
}
