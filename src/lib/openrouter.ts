import { getDb } from "./db";

interface OpenRouterRawModel {
  id: string;
  name?: string;
  description?: string;
  context_length?: number;
  architecture?: {
    input_modalities?: string[];
    output_modalities?: string[];
  };
  supported_parameters?: string[];
  pricing?: {
    prompt?: string;
    completion?: string;
  };
}

function vendorFromOpenRouterId(id: string): string {
  const prefix = id.split("/")[0] || "openrouter";
  const map: Record<string, string> = {
    openai: "OpenAI",
    anthropic: "Anthropic",
    google: "Google",
    deepseek: "DeepSeek",
    "x-ai": "xAI",
    "meta-llama": "Meta",
    qwen: "Alibaba Qwen",
    mistralai: "Mistral",
    nvidia: "NVIDIA",
    baidu: "Baidu",
    perplexity: "Perplexity",
    "z-ai": "Zhipu GLM",
    cohere: "Cohere",
    openrouter: "OpenRouter",
  };
  return map[prefix] || prefix.charAt(0).toUpperCase() + prefix.slice(1);
}

export async function syncOpenRouterCatalog(markupPct = 0): Promise<{
  totalFetched: number;
  synced: number;
  freeCount: number;
  paidCount: number;
}> {
  const res = await fetch("https://openrouter.ai/api/v1/models", {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`OpenRouter catalog returned HTTP ${res.status}`);
  }
  const payload = (await res.json()) as { data?: OpenRouterRawModel[] };
  const rawModels = payload.data || [];

  const db = getDb();
  const safeMarkup = Math.max(0, Math.min(200, Number.isFinite(markupPct) ? markupPct : 0));
  const multiplier = 1 + safeMarkup / 100;

  const upsert = db.prepare(`
    INSERT INTO models (
      id, name, vendor, description, tier, type, context_window,
      capabilities_json, input_price_per_1m_usd, output_price_per_1m_usd,
      token_multiplier, upstream_provider, upstream_model_id, enabled, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'openrouter', ?, 1, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      vendor = excluded.vendor,
      description = excluded.description,
      tier = excluded.tier,
      type = excluded.type,
      context_window = excluded.context_window,
      capabilities_json = excluded.capabilities_json,
      input_price_per_1m_usd = excluded.input_price_per_1m_usd,
      output_price_per_1m_usd = excluded.output_price_per_1m_usd,
      upstream_provider = 'openrouter',
      upstream_model_id = excluded.upstream_model_id
  `);

  let synced = 0;
  let freeCount = 0;
  let paidCount = 0;

  db.exec("BEGIN");
  try {
    for (const m of rawModels) {
      if (!m.id || m.id.includes(":batch")) continue;

      const rawPrompt = Number(m.pricing?.prompt ?? 0);
      const rawCompletion = Number(m.pricing?.completion ?? 0);
      if (!Number.isFinite(rawPrompt) || !Number.isFinite(rawCompletion)) {
        continue;
      }

      const isDynamicRouter = rawPrompt < 0 || rawCompletion < 0;
      const isFree =
        !isDynamicRouter &&
        (m.id.endsWith(":free") ||
          m.id === "openrouter/free" ||
          (rawPrompt === 0 && rawCompletion === 0));

      // Dynamic routers (e.g. openrouter/auto) use -1 pricing in OpenRouter metadata
      const effectivePrompt = isDynamicRouter ? 0.0000015 : rawPrompt;
      const effectiveCompletion = isDynamicRouter ? 0.000006 : rawCompletion;

      const inPer1m = isFree ? 0 : Number((effectivePrompt * 1_000_000 * multiplier).toFixed(4));
      const outPer1m = isFree ? 0 : Number((effectiveCompletion * 1_000_000 * multiplier).toFixed(4));

      const params = m.supported_parameters || [];
      const inMods = m.architecture?.input_modalities || ["text"];
      const caps: string[] = ["streaming"];
      if (inMods.includes("image")) caps.push("vision");
      if (params.includes("tools")) caps.push("tools");
      if (params.includes("reasoning") || params.includes("include_reasoning")) caps.push("reasoning");
      if (params.includes("response_format") || params.includes("structured_outputs")) caps.push("json_mode");

      const modelType: "chat" | "reasoning" = caps.includes("reasoning") ? "reasoning" : "chat";
      const cleanName = (m.name || m.id).replace(/^[^:]+:\s*/, "").trim();
      const desc = (m.description || `${vendorFromOpenRouterId(m.id)} model routed via OpenRouter.`)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 220);

      const sortOrder = isFree ? 10 + (synced % 40) : 60 + Math.min(400, synced);

      upsert.run(
        m.id,
        cleanName,
        vendorFromOpenRouterId(m.id),
        desc,
        isFree ? "free" : "paid",
        modelType,
        m.context_length && m.context_length > 0 ? m.context_length : 128000,
        JSON.stringify(caps),
        inPer1m,
        outPer1m,
        isFree ? 1 : Math.max(1, Math.round(outPer1m / 2)),
        m.id,
        sortOrder
      );

      synced++;
      if (isFree) freeCount++;
      else paidCount++;
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return { totalFetched: rawModels.length, synced, freeCount, paidCount };
}

declare global {
  var __omniAutoSyncPromise: Promise<void> | undefined;
}

export async function ensureOpenRouterCatalog(): Promise<void> {
  const db = getDb();
  const count = (db.prepare("SELECT COUNT(*) as cnt FROM models").get() as { cnt: number }).cnt;
  if (count >= 100) return;
  if (!globalThis.__omniAutoSyncPromise) {
    globalThis.__omniAutoSyncPromise = syncOpenRouterCatalog(0)
      .then(() => undefined)
      .catch(() => undefined);
  }
  await globalThis.__omniAutoSyncPromise;
}

export async function testProviderKey(params: {
  provider: string;
  baseUrl: string;
  apiKey: string;
}): Promise<{ ok: boolean; details: string }> {
  const { provider, baseUrl, apiKey } = params;
  if (!apiKey.trim()) {
    return { ok: false, details: "No API key provided." };
  }

  try {
    if (provider === "openrouter") {
      const r = await fetch("https://openrouter.ai/api/v1/auth/key", {
        headers: { Authorization: `Bearer ${apiKey.trim()}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) {
        return { ok: false, details: `OpenRouter auth check failed (HTTP ${r.status}).` };
      }
      const data = (await r.json()) as {
        data?: { label?: string; limit_remaining?: number | null; is_free_tier?: boolean };
      };
      const rem = data.data?.limit_remaining;
      const tierLabel = data.data?.is_free_tier ? "Free Tier" : "Paid Credits";
      return {
        ok: true,
        details: `Connected (${tierLabel}${typeof rem === "number" ? `, $${rem.toFixed(2)} remaining` : ""})`,
      };
    }

    if (provider === "anthropic") {
      const r = await fetch(`${baseUrl.replace(/\/$/, "")}/models`, {
        headers: { "x-api-key": apiKey.trim(), "anthropic-version": "2023-06-01" },
        signal: AbortSignal.timeout(8000),
      });
      return r.ok
        ? { ok: true, details: "Anthropic API key verified." }
        : { ok: false, details: `Anthropic returned HTTP ${r.status}.` };
    }

    const r = await fetch(`${baseUrl.replace(/\/$/, "")}/models`, {
      headers: { Authorization: `Bearer ${apiKey.trim()}` },
      signal: AbortSignal.timeout(8000),
    });
    return r.ok
      ? { ok: true, details: `${provider} API key verified.` }
      : { ok: false, details: `${provider} returned HTTP ${r.status}.` };
  } catch (err) {
    return {
      ok: false,
      details: err instanceof Error ? err.message : "Network error while testing key.",
    };
  }
}
