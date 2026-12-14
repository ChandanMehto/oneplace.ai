import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { FREE_RPM_LIMIT, PAID_RPM_LIMIT } from "@/lib/config";
import { getDb, type DbModel } from "@/lib/db";
import { resolveUpstreamConfig, streamModelCompletion, type ChatMessageInput } from "@/lib/gateway";
import { checkModelAccess, recordUsageAndCharge } from "@/lib/pricing";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in to use the AI Playground." }, { status: 401 });
  }

  const rpmLimit = user.wallet_balance_micros > 0 ? PAID_RPM_LIMIT : FREE_RPM_LIMIT;
  const rl = checkRateLimit(`pg:${user.id}`, rpmLimit);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Rate limit reached (${rpmLimit} req/min). Please retry in ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: {
    conversation_id?: string;
    model_id?: string;
    messages?: ChatMessageInput[];
    system_prompt?: string;
    temperature?: number;
    max_tokens?: number;
    save_history?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (!body.model_id || !Array.isArray(body.messages) || body.messages.length === 0) {
    return NextResponse.json({ error: "model_id and non-empty messages are required." }, { status: 400 });
  }

  const db = getDb();
  const model = db.prepare("SELECT * FROM models WHERE id = ?").get(body.model_id) as DbModel | undefined;
  if (!model) {
    return NextResponse.json({ error: `Unknown model '${body.model_id}'.` }, { status: 404 });
  }

  const access = checkModelAccess(user, model);
  if (!access.allowed || access.billingMode === "blocked") {
    return NextResponse.json(
      {
        error: {
          code: access.errorCode || "payment_required",
          message: access.errorMessage || "Insufficient balance or free quota exhausted.",
          model_id: model.id,
          model_tier: model.tier,
        },
      },
      { status: access.statusCode }
    );
  }

  const route = resolveUpstreamConfig(model, user.openrouter_api_key);
  if (route.mode === "key_required") {
    return NextResponse.json(
      {
        needs_api_key: true,
        error: {
          code: "upstream_key_required",
          message: `To run ${model.name} (${route.targetModelId}) on its real AI engine instead of ChatGPT, connect an OpenRouter API key (free at openrouter.ai/keys) or configure ${model.vendor} in /admin.`,
          model_id: model.id,
          target_model_id: route.targetModelId,
        },
      },
      { status: 424 }
    );
  }

  const saveHistory = body.save_history !== false;
  let conversationId = body.conversation_id;
  const now = new Date().toISOString();
  const lastUserMessage = [...body.messages].reverse().find((m) => m.role === "user");
  const lastUserText =
    lastUserMessage && typeof lastUserMessage.content === "string"
      ? lastUserMessage.content.trim()
      : "";

  if (!lastUserMessage || !lastUserText) {
    return NextResponse.json({ error: "Please enter a non-empty message." }, { status: 400 });
  }

  if (saveHistory) {
    if (!conversationId) {
      conversationId = `conv_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
      const title = lastUserText.slice(0, 56);
      db.prepare(
        "INSERT INTO conversations (id, user_id, title, model_id, system_prompt, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).run(conversationId, user.id, title, model.id, body.system_prompt || "", now, now);
    } else {
      db.prepare("UPDATE conversations SET model_id = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(
        model.id,
        now,
        conversationId,
        user.id
      );
    }

    db.prepare(
      "INSERT INTO messages (id, conversation_id, role, content, reasoning, model_id, created_at) VALUES (?, ?, 'user', ?, '', ?, ?)"
    ).run(
      `msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`,
      conversationId,
      lastUserText,
      model.id,
      now
    );
  }

  const preparedMessages: ChatMessageInput[] = [];
  if (body.system_prompt && body.system_prompt.trim()) {
    preparedMessages.push({ role: "system", content: body.system_prompt.trim() });
  }
  for (const m of body.messages) {
    if (m.role !== "system" && typeof m.content === "string" && m.content.trim()) {
      preparedMessages.push({ role: m.role, content: m.content });
    }
  }

  const start = Date.now();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let fullText = "";
      let fullReasoning = "";
      let promptTokens = 0;
      let completionTokens = 0;
      let providerUsed = "openrouter";

      const sendEvent = (data: Record<string, unknown>) => {
        if (req.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {
          // stream closed
        }
      };

      try {
        if (conversationId) {
          sendEvent({ type: "meta", conversation_id: conversationId, model_id: model.id });
        }

        for await (const chunk of streamModelCompletion({
          model,
          messages: preparedMessages,
          temperature: body.temperature ?? 0.7,
          maxTokens: body.max_tokens ?? 1024,
          userOpenRouterKey: user.openrouter_api_key,
          signal: req.signal,
        })) {
          if (req.signal.aborted) break;
          if (chunk.type === "reasoning" && chunk.delta) {
            fullReasoning += chunk.delta;
            sendEvent({ type: "reasoning", delta: chunk.delta });
          } else if (chunk.type === "text" && chunk.delta) {
            fullText += chunk.delta;
            sendEvent({ type: "text", delta: chunk.delta });
          } else if (chunk.type === "done") {
            promptTokens = chunk.promptTokens ?? 0;
            completionTokens = chunk.completionTokens ?? 0;
            providerUsed = chunk.providerUsed ?? "openrouter";
          }
        }

        if (req.signal.aborted) {
          // Persist partial output if aborted mid-stream without error, charge only if tokens streamed
          if (saveHistory && conversationId && (fullText || fullReasoning)) {
            db.prepare(
              "INSERT INTO messages (id, conversation_id, role, content, reasoning, model_id, created_at) VALUES (?, ?, 'assistant', ?, ?, ?, ?)"
            ).run(
              `msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`,
              conversationId,
              fullText + "\n\n*[Stopped by user]*",
              fullReasoning,
              model.id,
              new Date().toISOString()
            );
          }
          return;
        }

        const latencyMs = Date.now() - start;
        if (!fullText && !fullReasoning) {
          throw new Error("Model returned an empty response.");
        }

        const billing = recordUsageAndCharge({
          user,
          model,
          source: "playground",
          promptTokens,
          completionTokens,
          billingMode: access.billingMode as "free_quota" | "wallet",
          latencyMs,
        });

        if (saveHistory && conversationId) {
          db.prepare(
            `INSERT INTO messages (
              id, conversation_id, role, content, reasoning, model_id,
              prompt_tokens, completion_tokens, cost_micros, billed_mode, created_at
            ) VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            `msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`,
            conversationId,
            fullText,
            fullReasoning,
            model.id,
            promptTokens,
            completionTokens,
            billing.costMicros,
            billing.billedMode,
            new Date().toISOString()
          );
        }

        sendEvent({
          type: "done",
          conversation_id: conversationId,
          usage: {
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
            total_tokens: promptTokens + completionTokens,
            cost_micros: billing.costMicros,
            billed_mode: billing.billedMode,
            wallet_balance_micros: billing.updatedWalletMicros,
            latency_ms: latencyMs,
            provider: providerUsed,
          },
        });
        if (!req.signal.aborted) {
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        }
      } catch (err) {
        if (!req.signal.aborted) {
          sendEvent({
            type: "error",
            error: err instanceof Error ? err.message : "Streaming error",
          });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
