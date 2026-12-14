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
  "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key, anthropic-api-key, x-goog-api-key",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: Request) {
  const auth = authenticateApiKey(req.headers);
  if (!auth) {
    return NextResponse.json(
      { error: { message: "Invalid or missing API key. Pass Authorization: Bearer om_live_...", type: "invalid_request_error", code: "invalid_api_key" } },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  const rpmLimit = auth.user.wallet_balance_micros > 0 ? PAID_RPM_LIMIT : FREE_RPM_LIMIT;
  const rl = checkRateLimit(`api:${auth.user.id}`, rpmLimit);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: { message: `Rate limit exceeded (${rpmLimit} req/min). Retry in ${rl.retryAfterSeconds}s.`, type: "rate_limit_error", code: "rate_limit_exceeded" } },
      { status: 429, headers: { ...CORS_HEADERS, "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: {
    model?: string;
    messages?: ChatMessageInput[];
    stream?: boolean;
    temperature?: number;
    max_tokens?: number;
    tools?: unknown[];
    tool_choice?: unknown;
    response_format?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: { message: "Invalid JSON request body.", type: "invalid_request_error" } },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const modelId = body.model || "gpt-4o-mini";
  const db = getDb();
  const model = db.prepare("SELECT * FROM models WHERE id = ?").get(modelId) as DbModel | undefined;
  if (!model) {
    return NextResponse.json(
      { error: { message: `Model '${modelId}' not found. Check GET /v1/models.`, type: "invalid_request_error", code: "model_not_found" } },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  const access = checkModelAccess(auth.user, model, auth.apiKey);
  if (!access.allowed || access.billingMode === "blocked") {
    return NextResponse.json(
      {
        error: {
          message: access.errorMessage,
          type: "insufficient_quota",
          code: access.errorCode,
        },
      },
      { status: access.statusCode, headers: CORS_HEADERS }
    );
  }

  const messages: ChatMessageInput[] = Array.isArray(body.messages) ? body.messages : [];
  const headerOpenRouterKey = req.headers.get("x-openrouter-key") || auth.user.openrouter_api_key;

  const completionId = `chatcmpl-${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const created = Math.floor(Date.now() / 1000);
  const start = Date.now();

  if (body.stream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let promptTokens = 0;
        let completionTokens = 0;
        try {
          for await (const chunk of streamModelCompletion({
            model,
            messages,
            temperature: body.temperature,
            maxTokens: body.max_tokens,
            tools: body.tools,
            toolChoice: body.tool_choice,
            responseFormat: body.response_format,
            userOpenRouterKey: headerOpenRouterKey,
            signal: req.signal,
          })) {
            if (chunk.type === "reasoning" && chunk.delta) {
              const payload = {
                id: completionId,
                object: "chat.completion.chunk",
                created,
                model: model.id,
                choices: [{ index: 0, delta: { reasoning_content: chunk.delta }, finish_reason: null }],
              };
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
            } else if (chunk.type === "tool_calls" && chunk.toolCallsDelta) {
              const payload = {
                id: completionId,
                object: "chat.completion.chunk",
                created,
                model: model.id,
                choices: [{ index: 0, delta: { tool_calls: chunk.toolCallsDelta }, finish_reason: null }],
              };
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
            } else if (chunk.type === "text" && chunk.delta) {
              const payload = {
                id: completionId,
                object: "chat.completion.chunk",
                created,
                model: model.id,
                choices: [{ index: 0, delta: { content: chunk.delta }, finish_reason: null }],
              };
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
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

          const finalChunk = {
            id: completionId,
            object: "chat.completion.chunk",
            created,
            model: model.id,
            choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
            usage: {
              prompt_tokens: promptTokens,
              completion_tokens: completionTokens,
              total_tokens: promptTokens + completionTokens,
            },
          };
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(finalChunk)}\n\n`));
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        } catch (err) {
          const errPayload = {
            error: {
              message: err instanceof Error ? err.message : "Upstream inference error",
              type: "upstream_error",
            },
          };
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(errPayload)}\n\n`));
        } finally {
          controller.close();
        }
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

  let content = "";
  let reasoning = "";
  let promptTokens = 0;
  let completionTokens = 0;

  try {
    for await (const chunk of streamModelCompletion({
      model,
      messages,
      temperature: body.temperature,
      maxTokens: body.max_tokens,
      tools: body.tools,
      toolChoice: body.tool_choice,
      responseFormat: body.response_format,
      userOpenRouterKey: headerOpenRouterKey,
      signal: req.signal,
    })) {
      if (chunk.type === "reasoning" && chunk.delta) reasoning += chunk.delta;
      if (chunk.type === "text" && chunk.delta) content += chunk.delta;
      if (chunk.type === "done") {
        promptTokens = chunk.promptTokens ?? 0;
        completionTokens = chunk.completionTokens ?? 0;
      }
    }
  } catch (err) {
    const status = err instanceof UpstreamKeyRequiredError ? 424 : 502;
    return NextResponse.json(
      {
        error: {
          message: err instanceof Error ? err.message : "Upstream inference failed",
          type: err instanceof UpstreamKeyRequiredError ? "upstream_key_required" : "upstream_error",
        },
      },
      { status, headers: CORS_HEADERS }
    );
  }

  const billing = recordUsageAndCharge({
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
      id: completionId,
      object: "chat.completion",
      created,
      model: model.id,
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content,
            ...(reasoning ? { reasoning_content: reasoning } : {}),
          },
          finish_reason: "stop",
        },
      ],
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: promptTokens + completionTokens,
      },
      omnimodel_billing: {
        mode: billing.billedMode,
        cost_usd: billing.costMicros / 1_000_000,
      },
    },
    { headers: CORS_HEADERS }
  );
}
