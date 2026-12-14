import { getDb, type DbModel, type DbProviderConfig } from "./db";

export type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: string } }
  | Record<string, unknown>;

export interface ChatMessageInput {
  role: "system" | "user" | "assistant" | "tool";
  content: string | ChatContentPart[] | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: unknown[];
}

export interface StreamChunk {
  type: "reasoning" | "text" | "tool_calls" | "done";
  delta?: string;
  toolCallsDelta?: unknown[];
  promptTokens?: number;
  completionTokens?: number;
  providerUsed?: string;
  targetModelUsed?: string;
  isPublicRelay?: boolean;
}

export class UpstreamKeyRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpstreamKeyRequiredError";
  }
}

function contentToText(content: ChatMessageInput["content"]): string {
  if (!content) return "";
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => ("text" in part && typeof part.text === "string" ? part.text : ""))
      .join("\n");
  }
  return "";
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

// Verified OpenRouter slugs for friendly / legacy model IDs
const OPENROUTER_MODEL_MAP: Record<string, string> = {
  "openrouter/free": "openrouter/free",
  "google/gemma-4-31b-it:free": "google/gemma-4-31b-it:free",
  "google/gemma-4-26b-a4b-it:free": "google/gemma-4-26b-a4b-it:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free": "nvidia/nemotron-3-ultra-550b-a55b:free",
  "nvidia/nemotron-3.5-lightning:free": "nvidia/nemotron-3.5-lightning:free",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free":
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
  "baidu/ernie-5.5-flash-preview:free": "baidu/ernie-5.5-flash-preview:free",
  "particle-ai/particle-1:free": "particle-ai/particle-1:free",
  "gpt-4o-mini": "openai/gpt-6.1-terra",
  "gemini-2.5-flash": "google/gemini-omni-1.2-flash",
  "claude-3.5-haiku": "anthropic/claude-haiku-5.5",
  "deepseek-v3-flash": "deepseek/deepseek-v4.1-flash-1017",
  "llama-4-scout": "meta-llama/llama-4-scout",
  "qwen-3-omni-flash": "google/gemma-4-26b-a4b-it:free",
  "grok-3-mini": "x-ai/grok-4.20",
  "glm-4.5-flash": "baidu/ernie-5.5-flash-preview:free",
  "claude-sonnet-4.5": "anthropic/claude-sonnet-5.5",
  "claude-opus-4.5": "anthropic/claude-opus-5.5",
  "gpt-5": "openai/gpt-6.2-astra",
  "gpt-4.1": "openai/gpt-6.2-sol",
  "o3-mini": "openai/gpt-6.2-sol-pro",
  "gemini-2.5-pro": "google/gemini-4-hydrogen",
  "deepseek-r1": "deepseek/deepseek-v4-pro",
  "grok-4": "x-ai/grok-4.7",
  "qwen-3-coder-480b": "qwen/qwen4-max",
  "llama-4-maverick": "meta-llama/llama-4-maverick",
  "mistral-large-2": "mistralai/pixtral-large-2502",
  "perplexity-sonar-pro": "google/gemini-4-neon",
};

export function normalizeMessages(raw: ChatMessageInput[]): ChatMessageInput[] {
  const cleaned = raw
    .filter((m) => {
      if (!m) return false;
      if (m.role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.length > 0) return true;
      if (typeof m.content === "string") return m.content.trim().length > 0;
      if (Array.isArray(m.content)) return m.content.length > 0;
      return false;
    })
    .map((m) => ({
      ...m,
      content: typeof m.content === "string" ? m.content.slice(0, 100_000) : m.content,
    }));

  if (cleaned.length <= 42) return cleaned;
  const sys = cleaned.filter((m) => m.role === "system").slice(0, 1);
  const rest = cleaned.filter((m) => m.role !== "system").slice(-40);
  return [...sys, ...rest];
}

export function resolveUpstreamConfig(
  model: DbModel,
  userOpenRouterKey?: string
): {
  mode: "configured" | "public_relay" | "key_required";
  provider?: DbProviderConfig;
  targetModelId: string;
} {
  const db = getDb();

  const openrouter = db
    .prepare("SELECT * FROM provider_configs WHERE provider = 'openrouter' AND enabled = 1")
    .get() as DbProviderConfig | undefined;

  const effectiveOpenRouterKey =
    (openrouter?.api_key || "").trim() || (userOpenRouterKey || "").trim();

  const openRouterSlug =
    OPENROUTER_MODEL_MAP[model.id] ||
    (model.upstream_model_id.includes("/")
      ? model.upstream_model_id
      : `${model.upstream_provider === "gemini" ? "google" : model.upstream_provider}/${model.upstream_model_id}`);

  // 1. OpenRouter-routed model with OpenRouter key (platform or user BYOK)
  if (model.upstream_provider === "openrouter" && effectiveOpenRouterKey) {
    return {
      mode: "configured",
      provider: {
        provider: "openrouter",
        label: openrouter?.label || "OpenRouter",
        base_url: openrouter?.base_url || "https://openrouter.ai/api/v1",
        api_key: effectiveOpenRouterKey,
        enabled: 1,
        updated_at: openrouter?.updated_at || new Date().toISOString(),
      },
      targetModelId: openRouterSlug,
    };
  }

  // 2. Direct vendor API key (openai, anthropic, gemini, deepseek, groq)
  const direct = db
    .prepare("SELECT * FROM provider_configs WHERE provider = ? AND enabled = 1")
    .get(model.upstream_provider) as DbProviderConfig | undefined;

  if (direct && direct.api_key.trim().length > 0) {
    return { mode: "configured", provider: direct, targetModelId: model.upstream_model_id };
  }

  // 3. Universal OpenRouter fallback for every vendor
  if (effectiveOpenRouterKey) {
    return {
      mode: "configured",
      provider: {
        provider: "openrouter",
        label: openrouter?.label || "OpenRouter",
        base_url: openrouter?.base_url || "https://openrouter.ai/api/v1",
        api_key: effectiveOpenRouterKey,
        enabled: 1,
        updated_at: openrouter?.updated_at || new Date().toISOString(),
      },
      targetModelId: openRouterSlug,
    };
  }

  // 4. Pollinations authenticated key (gen.pollinations.ai/v1 supports multiple models by exact slug!)
  const pollinations = db
    .prepare("SELECT * FROM provider_configs WHERE provider = 'pollinations' AND enabled = 1")
    .get() as DbProviderConfig | undefined;

  if (pollinations && pollinations.api_key.trim().length > 0) {
    return { mode: "configured", provider: pollinations, targetModelId: openRouterSlug };
  }

  // 5. LLM7 authenticated key
  const llm7 = db
    .prepare("SELECT * FROM provider_configs WHERE provider = 'llm7' AND enabled = 1")
    .get() as DbProviderConfig | undefined;

  if (llm7 && llm7.api_key.trim().length > 0) {
    return { mode: "configured", provider: llm7, targetModelId: openRouterSlug };
  }

  // 6. Keyless public relay ONLY for explicit ChatGPT-compatible fast demo model (never impersonate Claude/Gemini/DeepSeek!)
  if (model.id === "gpt-4o-mini" || model.id === "openai/gpt-5.4-nano") {
    return { mode: "public_relay", targetModelId: "openai-fast" };
  }

  return { mode: "key_required", targetModelId: openRouterSlug };
}

async function* streamOpenAICompatible(params: {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
  providerUsed: string;
  targetModelUsed: string;
  isPublicRelay: boolean;
  estimatedPromptTokens: number;
  signal?: AbortSignal;
}): AsyncGenerator<StreamChunk> {
  const res = await fetch(params.url, {
    method: "POST",
    headers: params.headers,
    body: JSON.stringify(params.body),
    signal: params.signal,
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}${errText ? `: ${errText.slice(0, 220)}` : ""}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let outputChars = 0;
  let inTokens = params.estimatedPromptTokens;
  let outTokens = 0;

  try {
    while (true) {
      if (params.signal?.aborted) break;
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const evt = JSON.parse(payload) as {
            error?: { message?: string };
            choices?: Array<{
              delta?: {
                content?: string;
                reasoning_content?: string;
                reasoning?: string;
                tool_calls?: unknown[];
              };
            }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number };
          };
          if (evt.error?.message) {
            throw new Error(evt.error.message);
          }
          if (evt.usage?.prompt_tokens) inTokens = evt.usage.prompt_tokens;
          if (evt.usage?.completion_tokens) outTokens = evt.usage.completion_tokens;
          const delta = evt.choices?.[0]?.delta;
          const rDelta = delta?.reasoning_content || delta?.reasoning;
          if (rDelta) {
            outputChars += rDelta.length;
            yield {
              type: "reasoning",
              delta: rDelta,
              providerUsed: params.providerUsed,
              targetModelUsed: params.targetModelUsed,
              isPublicRelay: params.isPublicRelay,
            };
          }
          if (delta?.tool_calls && delta.tool_calls.length > 0) {
            outputChars += JSON.stringify(delta.tool_calls).length;
            yield {
              type: "tool_calls",
              toolCallsDelta: delta.tool_calls,
              providerUsed: params.providerUsed,
              targetModelUsed: params.targetModelUsed,
              isPublicRelay: params.isPublicRelay,
            };
          }
          if (delta?.content) {
            outputChars += delta.content.length;
            yield {
              type: "text",
              delta: delta.content,
              providerUsed: params.providerUsed,
              targetModelUsed: params.targetModelUsed,
              isPublicRelay: params.isPublicRelay,
            };
          }
        } catch (parseErr) {
          if (parseErr instanceof Error && parseErr.message && !parseErr.message.includes("JSON")) {
            throw parseErr;
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  yield {
    type: "done",
    promptTokens: inTokens,
    completionTokens: outTokens || Math.max(1, Math.ceil(outputChars / 4)),
    providerUsed: params.providerUsed,
    targetModelUsed: params.targetModelUsed,
    isPublicRelay: params.isPublicRelay,
  };
}

export async function* streamModelCompletion(params: {
  model: DbModel;
  messages: ChatMessageInput[];
  temperature?: number;
  maxTokens?: number;
  tools?: unknown[];
  toolChoice?: unknown;
  responseFormat?: unknown;
  userOpenRouterKey?: string;
  signal?: AbortSignal;
}): AsyncGenerator<StreamChunk> {
  const { model, signal } = params;
  const messages = normalizeMessages(params.messages);
  if (messages.length === 0) {
    throw new Error("At least one non-empty message is required.");
  }

  const resolved = resolveUpstreamConfig(model, params.userOpenRouterKey);
  if (resolved.mode === "key_required") {
    throw new UpstreamKeyRequiredError(
      `Model '${model.name}' (${resolved.targetModelId}) needs an OpenRouter (or ${model.vendor}) API key so it runs on its real AI engine instead of ChatGPT. Click 'Connect OpenRouter Key' above or configure it in /admin.`
    );
  }

  const temperature = Math.max(0, Math.min(2, Number(params.temperature ?? 0.7)));
  const maxTokens = Math.max(1, Math.min(16384, Math.round(Number(params.maxTokens ?? 1024))));
  const promptText = messages.map((m) => contentToText(m.content)).join("\n");
  const estimatedPromptTokens = estimateTokens(promptText);

  if (resolved.mode === "configured" && resolved.provider) {
    const provider = resolved.provider;

    if (provider.provider === "anthropic") {
      const systemMsg = messages
        .filter((m) => m.role === "system")
        .map((m) => contentToText(m.content))
        .join("\n");
      const anthropicMessages = messages
        .filter((m) => m.role !== "system")
        .map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: contentToText(m.content),
        }));

      const res = await fetch(`${provider.base_url.replace(/\/$/, "")}/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": provider.api_key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: resolved.targetModelId,
          max_tokens: maxTokens,
          temperature,
          stream: true,
          ...(systemMsg ? { system: systemMsg } : {}),
          messages: anthropicMessages,
        }),
        signal,
      });

      if (!res.ok || !res.body) {
        const errText = await res.text().catch(() => "");
        throw new Error(`Anthropic upstream HTTP ${res.status}: ${errText.slice(0, 200)}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let outputChars = 0;
      let inTokens = estimatedPromptTokens;
      let outTokens = 0;

      try {
        while (true) {
          if (signal?.aborted) break;
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const evt = JSON.parse(payload) as {
                type?: string;
                delta?: { type?: string; text?: string; thinking?: string };
                message?: { usage?: { input_tokens?: number } };
                usage?: { output_tokens?: number };
              };
              if (evt.message?.usage?.input_tokens) inTokens = evt.message.usage.input_tokens;
              if (evt.usage?.output_tokens) outTokens = evt.usage.output_tokens;
              if (evt.type === "content_block_delta" && evt.delta?.text) {
                outputChars += evt.delta.text.length;
                yield {
                  type: "text",
                  delta: evt.delta.text,
                  providerUsed: provider.provider,
                  targetModelUsed: resolved.targetModelId,
                };
              } else if (evt.type === "content_block_delta" && evt.delta?.thinking) {
                outputChars += evt.delta.thinking.length;
                yield {
                  type: "reasoning",
                  delta: evt.delta.thinking,
                  providerUsed: provider.provider,
                  targetModelUsed: resolved.targetModelId,
                };
              }
            } catch {
              // ignore fragment
            }
          }
        }
      } finally {
        reader.releaseLock();
      }

      yield {
        type: "done",
        promptTokens: inTokens,
        completionTokens: outTokens || Math.max(1, Math.ceil(outputChars / 4)),
        providerUsed: provider.provider,
        targetModelUsed: resolved.targetModelId,
        isPublicRelay: false,
      };
      return;
    }

    const headers: Record<string, string> = {
      "content-type": "application/json",
      authorization: `Bearer ${provider.api_key}`,
    };
    if (provider.provider === "openrouter") {
      headers["HTTP-Referer"] = "https://omnimodel.local";
      headers["X-Title"] = "OmniModel Gateway";
    }

    const url = `${provider.base_url.replace(/\/$/, "")}/chat/completions`;
    const bodyPayload: Record<string, unknown> = {
      model: resolved.targetModelId,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: true,
      ...(params.tools ? { tools: params.tools } : {}),
      ...(params.toolChoice !== undefined ? { tool_choice: params.toolChoice } : {}),
      ...(params.responseFormat ? { response_format: params.responseFormat } : {}),
      ...(provider.provider === "openai" || provider.provider === "openrouter"
        ? { stream_options: { include_usage: true } }
        : {}),
    };

    try {
      yield* streamOpenAICompatible({
        url,
        headers,
        body: bodyPayload,
        providerUsed: provider.provider,
        targetModelUsed: resolved.targetModelId,
        isPublicRelay: false,
        estimatedPromptTokens,
        signal,
      });
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (
        !signal?.aborted &&
        provider.provider === "openrouter" &&
        model.tier === "free" &&
        resolved.targetModelId !== "openrouter/free" &&
        (msg.includes("429") || msg.includes("503") || msg.includes("502") || msg.includes("404"))
      ) {
        yield* streamOpenAICompatible({
          url,
          headers,
          body: { ...bodyPayload, model: "openrouter/free" },
          providerUsed: "openrouter (auto-fallback)",
          targetModelUsed: "openrouter/free",
          isPublicRelay: false,
          estimatedPromptTokens,
          signal,
        });
        return;
      }
      throw err;
    }
  }

  // Keyless public ChatGPT relay (explicitly only for gpt-4o-mini / openai-fast)
  const relayBody = {
    model: resolved.targetModelId,
    messages: messages.map((m) => ({
      role: m.role === "tool" ? "user" : m.role,
      content: contentToText(m.content),
    })),
    temperature,
    max_tokens: maxTokens,
    stream: true,
  };

  try {
    yield* streamOpenAICompatible({
      url: "https://text.pollinations.ai/openai",
      headers: { "content-type": "application/json" },
      body: relayBody,
      providerUsed: "pollinations-public",
      targetModelUsed: "openai-fast",
      isPublicRelay: true,
      estimatedPromptTokens,
      signal,
    });
  } catch (err) {
    if (signal?.aborted) return;
    const msg = err instanceof Error ? err.message : "Public relay unavailable";
    if (msg.includes("503") || msg.includes("429") || msg.includes("FREE_LIMIT")) {
      await new Promise((r) => setTimeout(r, 2500));
      if (signal?.aborted) return;
      try {
        yield* streamOpenAICompatible({
          url: "https://text.pollinations.ai/openai",
          headers: { "content-type": "application/json" },
          body: { ...relayBody, model: "openai" },
          providerUsed: "pollinations-public",
          targetModelUsed: "openai",
          isPublicRelay: true,
          estimatedPromptTokens,
          signal,
        });
        return;
      } catch {
        throw new Error(
          "Public ChatGPT relay is rate-limited right now. Connect your OpenRouter API key to run all 400+ models without relay limits."
        );
      }
    }
    throw new Error(`Public relay error (${msg}). Connect an OpenRouter API key for dedicated routing.`);
  }
}
