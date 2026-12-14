import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { FREE_MONTHLY_TOKENS, MICROS_PER_USD } from "./config";

export interface DbUser {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: "user" | "admin";
  wallet_balance_micros: number;
  free_tokens_used_month: number;
  free_tokens_reset_at: string;
  free_tokens_used_today: number;
  free_tokens_day: string;
  openrouter_api_key?: string;
  created_at: string;
}

export interface DbModel {
  id: string;
  name: string;
  vendor: string;
  description: string;
  tier: "free" | "paid";
  type: "chat" | "reasoning" | "image";
  context_window: number;
  capabilities_json: string;
  input_price_per_1m_usd: number;
  output_price_per_1m_usd: number;
  token_multiplier: number;
  upstream_provider: string;
  upstream_model_id: string;
  enabled: number;
  sort_order: number;
}

export interface DbProviderConfig {
  provider: string;
  label: string;
  base_url: string;
  api_key: string;
  enabled: number;
  updated_at: string;
}

export interface DbApiKey {
  id: string;
  user_id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  scopes: string;
  spend_limit_micros: number | null;
  spent_micros: number;
  active: number;
  last_used_at: string | null;
  created_at: string;
}

const DATA_DIR = path.join(process.cwd(), "data");
const NEW_DB_PATH = path.join(DATA_DIR, "oneplace.db");
const LEGACY_DB_PATH = path.join(DATA_DIR, "omnimodel.db");
const DB_PATH =
  fs.existsSync(NEW_DB_PATH) || !fs.existsSync(LEGACY_DB_PATH) ? NEW_DB_PATH : LEGACY_DB_PATH;

declare global {
  var __omniDb: DatabaseSync | undefined;
}

function hashPasswordRaw(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function hashApiKeyRaw(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

function nextMonthResetIso(): string {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0));
  return next.toISOString();
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      wallet_balance_micros INTEGER NOT NULL DEFAULT 0,
      free_tokens_used_month INTEGER NOT NULL DEFAULT 0,
      free_tokens_reset_at TEXT NOT NULL,
      free_tokens_used_today INTEGER NOT NULL DEFAULT 0,
      free_tokens_day TEXT NOT NULL,
      openrouter_api_key TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS models (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      vendor TEXT NOT NULL,
      description TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'paid',
      type TEXT NOT NULL DEFAULT 'chat',
      context_window INTEGER NOT NULL DEFAULT 128000,
      capabilities_json TEXT NOT NULL DEFAULT '["streaming","tools"]',
      input_price_per_1m_usd REAL NOT NULL,
      output_price_per_1m_usd REAL NOT NULL,
      token_multiplier REAL NOT NULL DEFAULT 1,
      upstream_provider TEXT NOT NULL DEFAULT 'openrouter',
      upstream_model_id TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 100
    );

    CREATE TABLE IF NOT EXISTS provider_configs (
      provider TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      base_url TEXT NOT NULL,
      api_key TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT UNIQUE NOT NULL,
      scopes TEXT NOT NULL DEFAULT 'inference,models:read',
      spend_limit_micros INTEGER,
      spent_micros INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      last_used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      amount_micros INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      payment_method TEXT NOT NULL,
      pack_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed',
      reference TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS usage_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      api_key_id TEXT,
      model_id TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'playground',
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      cost_micros INTEGER NOT NULL DEFAULT 0,
      billed_mode TEXT NOT NULL,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      status_code INTEGER NOT NULL DEFAULT 200,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      model_id TEXT NOT NULL,
      system_prompt TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      reasoning TEXT NOT NULL DEFAULT '',
      model_id TEXT,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      cost_micros INTEGER NOT NULL DEFAULT 0,
      billed_mode TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS promo_codes (
      code TEXT PRIMARY KEY,
      bonus_micros INTEGER NOT NULL,
      max_uses INTEGER NOT NULL DEFAULT 1000,
      used_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS promo_redemptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      code TEXT NOT NULL,
      redeemed_at TEXT NOT NULL,
      UNIQUE(user_id, code)
    );

    CREATE TABLE IF NOT EXISTS payment_orders (
      order_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      cf_order_id TEXT,
      payment_session_id TEXT,
      pack_id TEXT,
      pack_name TEXT NOT NULL,
      pay_amount_inr REAL NOT NULL,
      credit_micros INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'CREATED',
      cf_payment_id TEXT,
      payment_method TEXT,
      credited INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // Idempotent migration for existing databases
  const userCols = db.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === "openrouter_api_key")) {
    db.exec("ALTER TABLE users ADD COLUMN openrouter_api_key TEXT NOT NULL DEFAULT ''");
  }
}

function seedDatabase(db: DatabaseSync): void {
  const modelCount = (db.prepare("SELECT COUNT(*) as cnt FROM models").get() as { cnt: number }).cnt;
  const now = new Date().toISOString();

  if (modelCount === 0) {
    const models: Array<Omit<DbModel, "enabled"> & { enabled?: number }> = [
      // FREE TIER (8 fast/open models included in 1M free monthly tokens)
      {
        id: "gpt-4o-mini",
        name: "GPT-4o Mini",
        vendor: "OpenAI",
        description: "Fast, multimodal everyday model for chat, coding, and tool calls.",
        tier: "free",
        type: "chat",
        context_window: 128000,
        capabilities_json: JSON.stringify(["streaming", "vision", "tools", "json_mode"]),
        input_price_per_1m_usd: 0.15,
        output_price_per_1m_usd: 0.6,
        token_multiplier: 1,
        upstream_provider: "openai",
        upstream_model_id: "gpt-4o-mini",
        sort_order: 1,
      },
      {
        id: "gemini-2.5-flash",
        name: "Gemini 2.5 Flash",
        vendor: "Google",
        description: "Ultra-low-latency 1M context model great for documents and quick reasoning.",
        tier: "free",
        type: "chat",
        context_window: 1000000,
        capabilities_json: JSON.stringify(["streaming", "vision", "tools", "reasoning", "json_mode"]),
        input_price_per_1m_usd: 0.15,
        output_price_per_1m_usd: 0.6,
        token_multiplier: 1,
        upstream_provider: "gemini",
        upstream_model_id: "gemini-2.5-flash",
        sort_order: 2,
      },
      {
        id: "claude-3.5-haiku",
        name: "Claude 3.5 Haiku",
        vendor: "Anthropic",
        description: "Crisp, high-speed Anthropic model tuned for instant replies and structured tasks.",
        tier: "free",
        type: "chat",
        context_window: 200000,
        capabilities_json: JSON.stringify(["streaming", "tools", "vision", "json_mode"]),
        input_price_per_1m_usd: 0.8,
        output_price_per_1m_usd: 4.0,
        token_multiplier: 1.5,
        upstream_provider: "anthropic",
        upstream_model_id: "claude-3-5-haiku-latest",
        sort_order: 3,
      },
      {
        id: "deepseek-v3-flash",
        name: "DeepSeek V3 Chat",
        vendor: "DeepSeek",
        description: "Open-weights powerhouse with strong coding and multilingual fluency.",
        tier: "free",
        type: "chat",
        context_window: 128000,
        capabilities_json: JSON.stringify(["streaming", "tools", "json_mode"]),
        input_price_per_1m_usd: 0.27,
        output_price_per_1m_usd: 1.1,
        token_multiplier: 1,
        upstream_provider: "deepseek",
        upstream_model_id: "deepseek-chat",
        sort_order: 4,
      },
      {
        id: "llama-4-scout",
        name: "Llama 4 Scout",
        vendor: "Meta",
        description: "Blazing-fast open MoE model ideal for summaries, chat, and high-throughput workflows.",
        tier: "free",
        type: "chat",
        context_window: 512000,
        capabilities_json: JSON.stringify(["streaming", "vision", "tools"]),
        input_price_per_1m_usd: 0.15,
        output_price_per_1m_usd: 0.45,
        token_multiplier: 1,
        upstream_provider: "groq",
        upstream_model_id: "meta-llama/llama-4-scout-17b-16e-instruct",
        sort_order: 5,
      },
      {
        id: "qwen-3-omni-flash",
        name: "Qwen 3 32B Flash",
        vendor: "Alibaba Qwen",
        description: "Balanced multilingual & coding model with crisp instruction following.",
        tier: "free",
        type: "chat",
        context_window: 131072,
        capabilities_json: JSON.stringify(["streaming", "tools", "reasoning", "json_mode"]),
        input_price_per_1m_usd: 0.14,
        output_price_per_1m_usd: 0.42,
        token_multiplier: 1,
        upstream_provider: "openrouter",
        upstream_model_id: "qwen/qwen3-32b",
        sort_order: 6,
      },
      {
        id: "grok-3-mini",
        name: "Grok 3 Mini",
        vendor: "xAI",
        description: "Compact reasoning and fast problem-solving model from xAI.",
        tier: "free",
        type: "reasoning",
        context_window: 131072,
        capabilities_json: JSON.stringify(["streaming", "reasoning", "tools"]),
        input_price_per_1m_usd: 0.3,
        output_price_per_1m_usd: 0.5,
        token_multiplier: 1,
        upstream_provider: "openrouter",
        upstream_model_id: "x-ai/grok-3-mini",
        sort_order: 7,
      },
      {
        id: "glm-4.5-flash",
        name: "GLM-4.5 Flash",
        vendor: "Zhipu GLM",
        description: "Lightweight generalist model for fast brainstorming and agent steps.",
        tier: "free",
        type: "chat",
        context_window: 128000,
        capabilities_json: JSON.stringify(["streaming", "tools"]),
        input_price_per_1m_usd: 0.12,
        output_price_per_1m_usd: 0.36,
        token_multiplier: 1,
        upstream_provider: "openrouter",
        upstream_model_id: "z-ai/glm-4.5-air",
        sort_order: 8,
      },

      // PAID FRONTIER TIER (unlocked with any micro top-up from $0.50+)
      {
        id: "claude-sonnet-4.5",
        name: "Claude Sonnet 4.5",
        vendor: "Anthropic",
        description: "Top-tier coding, architecture, and agentic execution model.",
        tier: "paid",
        type: "chat",
        context_window: 200000,
        capabilities_json: JSON.stringify(["streaming", "vision", "tools", "reasoning", "json_mode"]),
        input_price_per_1m_usd: 3.0,
        output_price_per_1m_usd: 15.0,
        token_multiplier: 5,
        upstream_provider: "anthropic",
        upstream_model_id: "claude-sonnet-4-5-20250929",
        sort_order: 10,
      },
      {
        id: "claude-opus-4.5",
        name: "Claude Opus 4.5",
        vendor: "Anthropic",
        description: "Maximum depth flagship for complex refactoring, research, and long-horizon tasks.",
        tier: "paid",
        type: "reasoning",
        context_window: 200000,
        capabilities_json: JSON.stringify(["streaming", "vision", "tools", "reasoning", "json_mode"]),
        input_price_per_1m_usd: 15.0,
        output_price_per_1m_usd: 75.0,
        token_multiplier: 15,
        upstream_provider: "anthropic",
        upstream_model_id: "claude-opus-4-5",
        sort_order: 11,
      },
      {
        id: "gpt-5",
        name: "GPT-5",
        vendor: "OpenAI",
        description: "OpenAI flagship model with adaptive reasoning, coding mastery, and multimodal input.",
        tier: "paid",
        type: "reasoning",
        context_window: 400000,
        capabilities_json: JSON.stringify(["streaming", "vision", "tools", "reasoning", "json_mode"]),
        input_price_per_1m_usd: 1.25,
        output_price_per_1m_usd: 10.0,
        token_multiplier: 4,
        upstream_provider: "openai",
        upstream_model_id: "gpt-5",
        sort_order: 12,
      },
      {
        id: "gpt-4.1",
        name: "GPT-4.1",
        vendor: "OpenAI",
        description: "Long-context 1M precision model built for codebases and strict instruction adherence.",
        tier: "paid",
        type: "chat",
        context_window: 1000000,
        capabilities_json: JSON.stringify(["streaming", "vision", "tools", "json_mode"]),
        input_price_per_1m_usd: 2.0,
        output_price_per_1m_usd: 8.0,
        token_multiplier: 4,
        upstream_provider: "openai",
        upstream_model_id: "gpt-4.1",
        sort_order: 13,
      },
      {
        id: "o3-mini",
        name: "OpenAI o3-mini",
        vendor: "OpenAI",
        description: "Dedicated STEM, math, and algorithmic reasoning specialist.",
        tier: "paid",
        type: "reasoning",
        context_window: 200000,
        capabilities_json: JSON.stringify(["streaming", "reasoning", "tools", "json_mode"]),
        input_price_per_1m_usd: 1.1,
        output_price_per_1m_usd: 4.4,
        token_multiplier: 3,
        upstream_provider: "openai",
        upstream_model_id: "o3-mini",
        sort_order: 14,
      },
      {
        id: "gemini-2.5-pro",
        name: "Gemini 2.5 Pro",
        vendor: "Google",
        description: "Google's flagship thinking model with massive 1M context and deep analytical skills.",
        tier: "paid",
        type: "reasoning",
        context_window: 1000000,
        capabilities_json: JSON.stringify(["streaming", "vision", "tools", "reasoning", "json_mode"]),
        input_price_per_1m_usd: 1.25,
        output_price_per_1m_usd: 10.0,
        token_multiplier: 4,
        upstream_provider: "gemini",
        upstream_model_id: "gemini-2.5-pro",
        sort_order: 15,
      },
      {
        id: "deepseek-r1",
        name: "DeepSeek R1",
        vendor: "DeepSeek",
        description: "Transparent chain-of-thought reasoning rivaling frontier models at a fraction of the cost.",
        tier: "paid",
        type: "reasoning",
        context_window: 128000,
        capabilities_json: JSON.stringify(["streaming", "reasoning", "tools"]),
        input_price_per_1m_usd: 0.55,
        output_price_per_1m_usd: 2.19,
        token_multiplier: 2,
        upstream_provider: "deepseek",
        upstream_model_id: "deepseek-reasoner",
        sort_order: 16,
      },
      {
        id: "grok-4",
        name: "Grok 4",
        vendor: "xAI",
        description: "High-intelligence reasoning and live synthesis flagship from xAI.",
        tier: "paid",
        type: "reasoning",
        context_window: 256000,
        capabilities_json: JSON.stringify(["streaming", "vision", "tools", "reasoning"]),
        input_price_per_1m_usd: 3.0,
        output_price_per_1m_usd: 15.0,
        token_multiplier: 5,
        upstream_provider: "openrouter",
        upstream_model_id: "x-ai/grok-4",
        sort_order: 17,
      },
      {
        id: "qwen-3-coder-480b",
        name: "Qwen 3 Coder 480B",
        vendor: "Alibaba Qwen",
        description: "Massive open MoE coding specialist tuned for agentic tool use and repo edits.",
        tier: "paid",
        type: "chat",
        context_window: 262144,
        capabilities_json: JSON.stringify(["streaming", "tools", "json_mode"]),
        input_price_per_1m_usd: 0.9,
        output_price_per_1m_usd: 3.6,
        token_multiplier: 2.5,
        upstream_provider: "openrouter",
        upstream_model_id: "qwen/qwen3-coder",
        sort_order: 18,
      },
      {
        id: "llama-4-maverick",
        name: "Llama 4 Maverick",
        vendor: "Meta",
        description: "400B-class open multimodal MoE model for creative writing and analytical synthesis.",
        tier: "paid",
        type: "chat",
        context_window: 1000000,
        capabilities_json: JSON.stringify(["streaming", "vision", "tools"]),
        input_price_per_1m_usd: 0.25,
        output_price_per_1m_usd: 0.95,
        token_multiplier: 1.5,
        upstream_provider: "openrouter",
        upstream_model_id: "meta-llama/llama-4-maverick",
        sort_order: 19,
      },
      {
        id: "mistral-large-2",
        name: "Mistral Large 2",
        vendor: "Mistral",
        description: "European frontier model with strong multilingual accuracy and JSON adherence.",
        tier: "paid",
        type: "chat",
        context_window: 128000,
        capabilities_json: JSON.stringify(["streaming", "tools", "json_mode"]),
        input_price_per_1m_usd: 2.0,
        output_price_per_1m_usd: 6.0,
        token_multiplier: 3,
        upstream_provider: "openrouter",
        upstream_model_id: "mistralai/mistral-large-2411",
        sort_order: 20,
      },
      {
        id: "perplexity-sonar-pro",
        name: "Sonar Pro Search",
        vendor: "Perplexity",
        description: "Search-grounded model built for citation-backed real-time research.",
        tier: "paid",
        type: "chat",
        context_window: 200000,
        capabilities_json: JSON.stringify(["streaming", "json_mode"]),
        input_price_per_1m_usd: 3.0,
        output_price_per_1m_usd: 15.0,
        token_multiplier: 5,
        upstream_provider: "openrouter",
        upstream_model_id: "perplexity/sonar-pro",
        sort_order: 21,
      },
    ];

    const insertModel = db.prepare(`
      INSERT INTO models (
        id, name, vendor, description, tier, type, context_window,
        capabilities_json, input_price_per_1m_usd, output_price_per_1m_usd,
        token_multiplier, upstream_provider, upstream_model_id, enabled, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const m of models) {
      insertModel.run(
        m.id,
        m.name,
        m.vendor,
        m.description,
        m.tier,
        m.type,
        m.context_window,
        m.capabilities_json,
        m.input_price_per_1m_usd,
        m.output_price_per_1m_usd,
        m.token_multiplier,
        m.upstream_provider,
        m.upstream_model_id,
        m.enabled ?? 1,
        m.sort_order
      );
    }
  }

  // Ensure real live OpenRouter :free and frontier models exist even on upgraded DBs
  const openRouterExtras: Array<{
    id: string;
    name: string;
    vendor: string;
    description: string;
    tier: "free" | "paid";
    type: "chat" | "reasoning";
    ctx: number;
    caps: string[];
    inUsd: number;
    outUsd: number;
    sort: number;
  }> = [
    {
      id: "openrouter/free",
      name: "OpenRouter Free Auto-Router",
      vendor: "OpenRouter",
      description: "Automatically routes to the best available free OpenRouter model with zero cost.",
      tier: "free",
      type: "chat",
      ctx: 200000,
      caps: ["streaming", "tools", "reasoning"],
      inUsd: 0,
      outUsd: 0,
      sort: 0,
    },
    {
      id: "google/gemma-4-31b-it:free",
      name: "Gemma 4 31B (Free)",
      vendor: "Google",
      description: "Open-weights Google Gemma 4 31B model served free via OpenRouter.",
      tier: "free",
      type: "chat",
      ctx: 262144,
      caps: ["streaming", "vision", "tools"],
      inUsd: 0,
      outUsd: 0,
      sort: 2,
    },
    {
      id: "nvidia/nemotron-3-ultra-550b-a55b:free",
      name: "Nemotron 3 Ultra 550B (Free)",
      vendor: "NVIDIA",
      description: "550B MoE reasoning and coding powerhouse free via OpenRouter.",
      tier: "free",
      type: "reasoning",
      ctx: 1000000,
      caps: ["streaming", "reasoning", "tools"],
      inUsd: 0,
      outUsd: 0,
      sort: 3,
    },
    {
      id: "nvidia/nemotron-3.5-lightning:free",
      name: "Nemotron 3.5 Lightning (Free)",
      vendor: "NVIDIA",
      description: "1M-context ultra-fast free model on OpenRouter.",
      tier: "free",
      type: "chat",
      ctx: 1000000,
      caps: ["streaming", "tools"],
      inUsd: 0,
      outUsd: 0,
      sort: 4,
    },
    {
      id: "baidu/ernie-5.5-flash-preview:free",
      name: "ERNIE 5.5 Flash (Free)",
      vendor: "Baidu",
      description: "1M context fast multilingual model free via OpenRouter.",
      tier: "free",
      type: "chat",
      ctx: 1024000,
      caps: ["streaming", "tools"],
      inUsd: 0,
      outUsd: 0,
      sort: 5,
    },
    {
      id: "google/gemini-4-hydrogen",
      name: "Gemini 4 Hydrogen",
      vendor: "Google",
      description: "Next-gen Google reasoning & multimodal model via OpenRouter.",
      tier: "paid",
      type: "reasoning",
      ctx: 1000000,
      caps: ["streaming", "vision", "tools", "reasoning", "json_mode"],
      inUsd: 1.5,
      outUsd: 7.5,
      sort: 12,
    },
    {
      id: "anthropic/claude-sonnet-5.5",
      name: "Claude Sonnet 5.5",
      vendor: "Anthropic",
      description: "Anthropic flagship coding and agentic execution model on OpenRouter.",
      tier: "paid",
      type: "reasoning",
      ctx: 200000,
      caps: ["streaming", "vision", "tools", "reasoning", "json_mode"],
      inUsd: 2.0,
      outUsd: 10.0,
      sort: 13,
    },
    {
      id: "openai/gpt-6.2-sol",
      name: "OpenAI GPT-6.2 Sol",
      vendor: "OpenAI",
      description: "Fast high-intelligence OpenAI model routed via OpenRouter.",
      tier: "paid",
      type: "reasoning",
      ctx: 400000,
      caps: ["streaming", "vision", "tools", "reasoning", "json_mode"],
      inUsd: 2.0,
      outUsd: 10.0,
      sort: 14,
    },
    {
      id: "deepseek/deepseek-v4.1-flash-1017",
      name: "DeepSeek V4.1 Flash",
      vendor: "DeepSeek",
      description: "High-speed low-cost coding & reasoning model on OpenRouter.",
      tier: "paid",
      type: "chat",
      ctx: 128000,
      caps: ["streaming", "tools", "json_mode"],
      inUsd: 0.15,
      outUsd: 0.6,
      sort: 15,
    },
  ];

  const insertExtraModel = db.prepare(`
    INSERT OR IGNORE INTO models (
      id, name, vendor, description, tier, type, context_window,
      capabilities_json, input_price_per_1m_usd, output_price_per_1m_usd,
      token_multiplier, upstream_provider, upstream_model_id, enabled, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'openrouter', ?, 1, ?)
  `);
  for (const em of openRouterExtras) {
    insertExtraModel.run(
      em.id,
      em.name,
      em.vendor,
      em.description,
      em.tier,
      em.type,
      em.ctx,
      JSON.stringify(em.caps),
      em.inUsd,
      em.outUsd,
      em.tier === "free" ? 1 : 2,
      em.id,
      em.sort
    );
  }

  // Seed/ensure upstream provider configurations (reads optional env vars)
  const providers = [
    {
      provider: "openrouter",
      label: "OpenRouter (All Models — 1 Key)",
      base_url: "https://openrouter.ai/api/v1",
      api_key: process.env.OPENROUTER_API_KEY || "",
    },
    {
      provider: "openai",
      label: "OpenAI Direct",
      base_url: "https://api.openai.com/v1",
      api_key: process.env.OPENAI_API_KEY || "",
    },
    {
      provider: "anthropic",
      label: "Anthropic Direct",
      base_url: "https://api.anthropic.com/v1",
      api_key: process.env.ANTHROPIC_API_KEY || "",
    },
    {
      provider: "gemini",
      label: "Google Gemini (OpenAI Compat)",
      base_url: "https://generativelanguage.googleapis.com/v1beta/openai",
      api_key: process.env.GEMINI_API_KEY || "",
    },
    {
      provider: "deepseek",
      label: "DeepSeek Direct",
      base_url: "https://api.deepseek.com/v1",
      api_key: process.env.DEEPSEEK_API_KEY || "",
    },
    {
      provider: "groq",
      label: "Groq Fast Inference",
      base_url: "https://api.groq.com/openai/v1",
      api_key: process.env.GROQ_API_KEY || "",
    },
    {
      provider: "pollinations",
      label: "Pollinations AI (gen.pollinations.ai)",
      base_url: "https://gen.pollinations.ai/v1",
      api_key: process.env.POLLINATIONS_API_KEY || "",
    },
    {
      provider: "llm7",
      label: "LLM7 Gateway (api.llm7.io)",
      base_url: "https://api.llm7.io/v1",
      api_key: process.env.LLM7_API_KEY || "",
    },
  ];

  const insertProvider = db.prepare(`
    INSERT OR IGNORE INTO provider_configs (provider, label, base_url, api_key, enabled, updated_at)
    VALUES (?, ?, ?, ?, 1, ?)
  `);
  const fillEmptyProviderKey = db.prepare(`
    UPDATE provider_configs SET api_key = ?, updated_at = ? WHERE provider = ? AND (api_key IS NULL OR api_key = '')
  `);
  for (const p of providers) {
    insertProvider.run(p.provider, p.label, p.base_url, p.api_key, now);
    if (p.api_key) {
      fillEmptyProviderKey.run(p.api_key, now, p.provider);
    }
  }

  // Seed Demo User + Admin User
  const userCount = (db.prepare("SELECT COUNT(*) as cnt FROM users").get() as { cnt: number }).cnt;
  if (userCount === 0) {
    const demoId = "usr_demo_001";
    const adminId = "usr_admin_001";
    const resetAt = nextMonthResetIso();
    const day = todayUtc();

    const insertUser = db.prepare(`
      INSERT INTO users (
        id, email, name, password_hash, role, wallet_balance_micros,
        free_tokens_used_month, free_tokens_reset_at, free_tokens_used_today, free_tokens_day, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertUser.run(
      demoId,
      "demo@oneplace.ai",
      "Aarav Sharma (Demo)",
      hashPasswordRaw("demo1234"),
      "user",
      2_500_000, // $2.50 prepaid wallet balance
      142_800,   // used out of 1,000,000 free monthly tokens
      resetAt,
      24_500,
      day,
      now
    );

    insertUser.run(
      adminId,
      "admin@oneplace.ai",
      "Platform Admin",
      hashPasswordRaw("admin1234"),
      "admin",
      25_000_000, // $25.00
      12_000,
      resetAt,
      12_000,
      day,
      now
    );

    // Seed demo API key (known demo key for immediate local testing)
    const demoRawKey = "om_live_demo_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c";
    db.prepare(`
      INSERT INTO api_keys (id, user_id, name, key_prefix, key_hash, scopes, spend_limit_micros, spent_micros, active, last_used_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      "key_demo_001",
      demoId,
      "Cursor & Cline Default",
      "om_live_demo_9f8a",
      hashApiKeyRaw(demoRawKey),
      "inference,models:read",
      5_000_000,
      185_000,
      now,
      now
    );

    // Seed sample transactions
    const insertTx = db.prepare(`
      INSERT INTO transactions (id, user_id, type, amount_micros, currency, payment_method, pack_name, status, reference, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)
    `);
    insertTx.run("tx_001", demoId, "topup", 2_990_000, "INR", "upi", "Starter Top-Up ($2.99)", "UPI-4291084412", now);
    insertTx.run("tx_002", demoId, "promo", 500_000, "USD", "promo", "Promo WELCOME50", "WELCOME50", now);

    // Seed sample usage logs
    const insertLog = db.prepare(`
      INSERT INTO usage_logs (id, user_id, api_key_id, model_id, source, prompt_tokens, completion_tokens, total_tokens, cost_micros, billed_mode, latency_ms, status_code, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 200, ?)
    `);
    insertLog.run("log_001", demoId, null, "gemini-2.5-flash", "playground", 420, 980, 1400, 0, "free_quota", 640, now);
    insertLog.run("log_002", demoId, "key_demo_001", "claude-sonnet-4.5", "api", 1850, 1120, 2970, 22350, "wallet", 1180, now);
    insertLog.run("log_003", demoId, null, "deepseek-r1", "playground", 610, 1490, 2100, 3598, "wallet", 1520, now);

    // Seed sample conversation
    db.prepare(`
      INSERT INTO conversations (id, user_id, title, model_id, system_prompt, updated_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      "conv_demo_001",
      demoId,
      "Welcome to OnePlace Playground",
      "gemini-2.5-flash",
      "You are a helpful, concise AI assistant.",
      now,
      now
    );

    db.prepare(`
      INSERT INTO messages (id, conversation_id, role, content, reasoning, model_id, prompt_tokens, completion_tokens, cost_micros, billed_mode, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "msg_demo_001",
      "conv_demo_001",
      "assistant",
      `Welcome to **OnePlace**! You can switch between **${FREE_MONTHLY_TOKENS.toLocaleString()} free monthly tokens** on fast models (like \`gpt-4o-mini\`, \`gemini-2.5-flash\`, \`claude-3.5-haiku\`, and \`deepseek-v3-flash\`) or use your prepaid wallet balance for flagship models like \`claude-sonnet-4.5\`, \`gpt-5\`, and \`deepseek-r1\`.\n\nTry asking a question below or toggle **Compare Mode** to run two models side-by-side.`,
      "",
      "gemini-2.5-flash",
      0,
      92,
      0,
      "free_quota",
      now
    );
  }

  // Seed promo codes
  const promoCount = (db.prepare("SELECT COUNT(*) as cnt FROM promo_codes").get() as { cnt: number }).cnt;
  if (promoCount === 0) {
    const insertPromo = db.prepare("INSERT INTO promo_codes (code, bonus_micros, max_uses, used_count) VALUES (?, ?, 1000, 0)");
    insertPromo.run("WELCOME50", Math.round(0.5 * MICROS_PER_USD));
    insertPromo.run("FREEMODEL", Math.round(1.0 * MICROS_PER_USD));
    insertPromo.run("TOPUP2X", Math.round(2.0 * MICROS_PER_USD));
  }
}

export function getDb(): DatabaseSync {
  if (!globalThis.__omniDb) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const db = new DatabaseSync(DB_PATH);
    initSchema(db);
    seedDatabase(db);
    globalThis.__omniDb = db;
  }
  return globalThis.__omniDb;
}

/**
 * Ensures monthly and daily free-token counters reset automatically when a new day or month begins.
 */
export function refreshUserFreeQuotaCounters(user: DbUser): DbUser {
  const db = getDb();
  const now = new Date();
  const today = todayUtc();
  let updated = false;
  let usedMonth = user.free_tokens_used_month;
  let resetAt = user.free_tokens_reset_at;
  let usedToday = user.free_tokens_used_today;
  let day = user.free_tokens_day;

  if (new Date(user.free_tokens_reset_at).getTime() <= now.getTime()) {
    usedMonth = 0;
    resetAt = nextMonthResetIso();
    updated = true;
  }
  if (user.free_tokens_day !== today) {
    usedToday = 0;
    day = today;
    updated = true;
  }

  if (updated) {
    db.prepare(`
      UPDATE users
      SET free_tokens_used_month = ?, free_tokens_reset_at = ?, free_tokens_used_today = ?, free_tokens_day = ?
      WHERE id = ?
    `).run(usedMonth, resetAt, usedToday, day, user.id);

    return {
      ...user,
      free_tokens_used_month: usedMonth,
      free_tokens_reset_at: resetAt,
      free_tokens_used_today: usedToday,
      free_tokens_day: day,
    };
  }
  return user;
}
