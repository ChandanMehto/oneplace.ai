import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { authenticateApiKey } from "@/lib/auth";
import { FREE_RPM_LIMIT, PAID_RPM_LIMIT } from "@/lib/config";
import { getDb, type DbModel } from "@/lib/db";
import { streamModelCompletion, UpstreamKeyRequiredError, type ChatMessageInput } from "@/lib/gateway";
import { checkModelAccess, recordUsageAndCharge } from "@/lib/pricing";
import { checkRateLimit } from "@/lib/rate-limit";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key, anthropic-api-key, anthropic-version",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: Request) {
  const auth = authenticateApiKey(req.headers);
  if (!auth) {
    return NextResponse.json(
      { type: "error", error: { type: "authentication_error", message: "Invalid or missing x-api-key." } },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  const rpmLimit = auth.user.wallet_balance_micros > 0 ? PAID_RPM_LIMIT : FREE_RPM_LIMIT;
  const rl = checkRateLimit(`api:${auth.user.id}`, rpmLimit);
  if (!rl.allowed) {
    return NextResponse.json(
      { type: "error", error: { type: "rate_limit_error", message: `Rate limit exceeded (${rpmLimit} req/min). Retry in ${rl.retryAfterSeconds}s.` } },
      { status: 429, headers: { ...CORS_HEADERS, "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const body = (await req.json()) as {
    model?: string;
    system?: string;
    messages?: Array<{ role: "user" | "assistant"; content: string | Array<{ type: string; text?: string }> }>;
    max_tokens?: number;
    temperature?: number;
    stream?: boolean;
  };

  const modelId = body.model || "claude-3.5-haiku";
  const db = getDb();
  const model = db.prepare("SELECT * FROM models WHERE id = ?").get(modelId) as DbModel | undefined;
  if (!model) {
    return NextResponse.json(
      { type: "error", error: { type: "not_found_error", message: `Model '${modelId}' not found.` } },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  const access = checkModelAccess(auth.user, model, auth.apiKey);
  if (!access.allowed || access.billingMode === "blocked") {
    return NextResponse.json(
      { type: "error", error: { type: "payment_required", message: access.errorMessage } },
      { status: access.statusCode, headers: CORS_HEADERS }
    );
  }

  const messages: ChatMessageInput[] = [];
  if (body.system) messages.push({ role: "system", content: body.system });
  for (const m of body.messages || []) {
    messages.push({
      role: m.role,
      content:
        typeof m.content === "string"
          ? m.content
          : Array.isArray(m.content)
            ? m.content.map((p) => p.text || "").join("\n")
            : "",
    });
  }

  const msgId = `msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const start = Date.now();

  if (body.stream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let promptTokens = 0;
        let completionTokens = 0;
        const emit = (event: string, data: unknown) => {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        };

        emit("message_start", {
          type: "message_start",
          message: { id: msgId, type: "message", role: "assistant", model: model.id, content: [] },
        });
        emit("content_block_start", {
          type: "content_block_start",
          index: 0,
          content_block: { type: "text", text: "" },
        });

        for await (const chunk of streamModelCompletion({
          model,
          messages,
          temperature: body.temperature,
          maxTokens: body.max_tokens,
          userOpenRouterKey: auth.user.openrouter_api_key,
          signal: req.signal,
        })) {
          if (chunk.type === "text" && chunk.delta) {
            emit("content_block_delta", {
              type: "content_block_delta",
              index: 0,
              delta: { type: "text_delta", text: chunk.delta },
            });
          } else if (chunk.type === "done") {
            promptTokens = chunk.promptTokens ?? 0;
            completionTokens = chunk.completionTokens ?? 0;
          }
        }

        recordUsageAndCharge({
          user: auth.user,
          model,
          apiKey: auth.apiKey,
          source: "api",
          promptTokens,
          completionTokens,
          billingMode: access.billingMode as "free_quota" | "wallet",
          latencyMs: Date.now() - start,
        });

        emit("content_block_stop", { type: "content_block_stop", index: 0 });
        emit("message_delta", {
          type: "message_delta",
          delta: { stop_reason: "end_turn" },
          usage: { output_tokens: completionTokens },
        });
        emit("message_stop", { type: "message_stop" });
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  }

  let text = "";
  let promptTokens = 0;
  let completionTokens = 0;
  try {
    for await (const chunk of streamModelCompletion({
      model,
      messages,
      temperature: body.temperature,
      maxTokens: body.max_tokens,
      userOpenRouterKey: auth.user.openrouter_api_key,
      signal: req.signal,
    })) {
      if (chunk.type === "text" && chunk.delta) text += chunk.delta;
      if (chunk.type === "done") {
        promptTokens = chunk.promptTokens ?? 0;
        completionTokens = chunk.completionTokens ?? 0;
      }
    }
  } catch (err) {
    const status = err instanceof UpstreamKeyRequiredError ? 424 : 502;
    return NextResponse.json(
      {
        type: "error",
        error: {
          type: "api_error",
          message: err instanceof Error ? err.message : "Upstream inference failed",
        },
      },
      { status, headers: CORS_HEADERS }
    );
  }

  recordUsageAndCharge({
    user: auth.user,
    model,
    apiKey: auth.apiKey,
    source: "api",
    promptTokens,
    completionTokens,
    billingMode: access.billingMode as "free_quota" | "wallet",
    latencyMs: Date.now() - start,
  });

  return NextResponse.json(
    {
      id: msgId,
      type: "message",
      role: "assistant",
      model: model.id,
      content: [{ type: "text", text }],
      stop_reason: "end_turn",
      usage: { input_tokens: promptTokens, output_tokens: completionTokens },
    },
    { headers: CORS_HEADERS }
  );
}
