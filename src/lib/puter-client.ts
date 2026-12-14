"use client";

import type { PickerModel } from "@/components/ModelPicker";

interface PuterRawModel {
  id?: string;
  puterId?: string;
  name?: string;
  provider?: string;
  context?: number;
  max_tokens?: number;
}

interface PuterStreamPart {
  text?: string;
  reasoning?: string;
}

interface PuterGlobal {
  ai: {
    listModels: (provider?: string) => Promise<PuterRawModel[]>;
    chat: (
      messages: Array<{ role: string; content: string }>,
      options?: { model?: string; stream?: boolean; temperature?: number }
    ) => Promise<AsyncIterable<PuterStreamPart> | { message?: { content?: string } }>;
  };
}

declare global {
  interface Window {
    puter?: PuterGlobal;
  }
}

let puterLoadPromise: Promise<PuterGlobal> | null = null;

export function ensurePuterLoaded(): Promise<PuterGlobal> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Puter.js only runs in the browser."));
  }
  if (window.puter?.ai) {
    return Promise.resolve(window.puter);
  }
  if (!puterLoadPromise) {
    puterLoadPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src="https://js.puter.com/v2/"]');
      if (existing) {
        const wait = setInterval(() => {
          if (window.puter?.ai) {
            clearInterval(wait);
            resolve(window.puter);
          }
        }, 50);
        setTimeout(() => {
          clearInterval(wait);
          reject(new Error("Timed out waiting for Puter.js."));
        }, 12_000);
        return;
      }

      const script = document.createElement("script");
      script.src = "https://js.puter.com/v2/";
      script.async = true;
      script.onload = () => {
        if (window.puter?.ai) resolve(window.puter);
        else reject(new Error("Puter.js loaded without AI module."));
      };
      script.onerror = () => {
        puterLoadPromise = null;
        reject(new Error("Failed to load https://js.puter.com/v2/."));
      };
      document.head.appendChild(script);
    });
  }
  return puterLoadPromise;
}

export async function fetchPuterModels(): Promise<PickerModel[]> {
  const puter = await ensurePuterLoaded();
  const raw = await puter.ai.listModels();
  const seen = new Set<string>();
  const out: PickerModel[] = [];

  for (const m of raw || []) {
    const id = (m.puterId || m.id || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const providerRaw = (m.provider || id.split(":")[0] || "puter").trim();
    const vendor = providerRaw.charAt(0).toUpperCase() + providerRaw.slice(1);
    const name = (m.name || m.id || id).trim();

    out.push({
      id,
      name,
      vendor,
      tier: "free",
      type: id.toLowerCase().includes("reason") || id.toLowerCase().includes("r1") ? "reasoning" : "chat",
      context_window: m.context || m.max_tokens || 128000,
      capabilities: ["streaming", "puter-js"],
      input_price_per_1m_usd: 0,
      output_price_per_1m_usd: 0,
      routing_mode: "configured",
      routing_provider: "puter.js",
      target_model_id: id,
    });
  }

  return out;
}

export function resolvePuterModelId(requestedId: string, puterModels: PickerModel[]): string {
  if (puterModels.some((m) => m.id === requestedId)) return requestedId;
  const lower = requestedId.toLowerCase();

  const matchByKeyword = (kw: string) =>
    puterModels.find((m) => m.id.toLowerCase().includes(kw) || m.name.toLowerCase().includes(kw))?.id;

  if (lower.includes("claude")) return matchByKeyword("claude") || "claude-sonnet-4";
  if (lower.includes("gemini")) return matchByKeyword("gemini") || "gemini-2.5-flash";
  if (lower.includes("gemma")) return matchByKeyword("gemma") || matchByKeyword("gemini") || "gemini-2.5-flash";
  if (lower.includes("deepseek")) return matchByKeyword("deepseek") || "deepseek-chat";
  if (lower.includes("grok")) return matchByKeyword("grok") || "grok-3";
  if (lower.includes("llama")) return matchByKeyword("llama") || "meta-llama/Llama-3.3-70B-Instruct";
  if (lower.includes("qwen")) return matchByKeyword("qwen") || "qwen/qwen-2.5-72b-instruct";
  if (lower.includes("mistral") || lower.includes("pixtral")) return matchByKeyword("mistral") || "mistral-large-latest";
  if (lower.includes("gpt")) return matchByKeyword("gpt-4o") || "gpt-4o";

  return puterModels[0]?.id || "gpt-4o-mini";
}

export async function streamPuterCompletion(params: {
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  modelId: string;
  temperature?: number;
  signal?: AbortSignal;
  onText: (delta: string) => void;
  onReasoning?: (delta: string) => void;
}): Promise<{ text: string; reasoning: string }> {
  const puter = await ensurePuterLoaded();
  const resp = await puter.ai.chat(params.messages, {
    model: params.modelId,
    stream: true,
    temperature: params.temperature ?? 0.7,
  });

  let fullText = "";
  let fullReasoning = "";

  if (resp && Symbol.asyncIterator in Object(resp)) {
    for await (const part of resp as AsyncIterable<PuterStreamPart>) {
      if (params.signal?.aborted) break;
      if (part?.reasoning) {
        fullReasoning += part.reasoning;
        params.onReasoning?.(part.reasoning);
      }
      if (part?.text) {
        fullText += part.text;
        params.onText(part.text);
      }
    }
  } else if (resp && "message" in resp && resp.message?.content) {
    fullText = resp.message.content;
    params.onText(fullText);
  }

  return { text: fullText, reasoning: fullReasoning };
}
