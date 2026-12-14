import crypto from "node:crypto";
import {
  FREE_DAILY_TOKENS,
  FREE_MONTHLY_TOKENS,
  MICROS_PER_USD,
} from "./config";
import { getDb, type DbApiKey, type DbModel, type DbUser } from "./db";

export interface AccessDecision {
  allowed: boolean;
  statusCode: 200 | 402 | 403 | 429;
  billingMode: "free_quota" | "wallet" | "blocked";
  errorCode?: string;
  errorMessage?: string;
}

export function calculateCostMicros(
  model: DbModel,
  promptTokens: number,
  completionTokens: number
): number {
  const inputUsd = (promptTokens / 1_000_000) * model.input_price_per_1m_usd;
  const outputUsd = (completionTokens / 1_000_000) * model.output_price_per_1m_usd;
  return Math.max(1, Math.round((inputUsd + outputUsd) * MICROS_PER_USD));
}

export function checkModelAccess(
  user: DbUser,
  model: DbModel,
  apiKey?: DbApiKey | null
): AccessDecision {
  if (!model.enabled) {
    return {
      allowed: false,
      statusCode: 403,
      billingMode: "blocked",
      errorCode: "model_disabled",
      errorMessage: `Model '${model.id}' is currently disabled by the platform administrator.`,
    };
  }

  if (apiKey && apiKey.spend_limit_micros !== null && apiKey.spent_micros >= apiKey.spend_limit_micros) {
    return {
      allowed: false,
      statusCode: 402,
      billingMode: "blocked",
      errorCode: "api_key_spend_limit_reached",
      errorMessage: "This API key has reached its configured spend limit. Increase the cap or use another key.",
    };
  }

  const freeMonthlyRemaining = Math.max(0, FREE_MONTHLY_TOKENS - user.free_tokens_used_month);
  const freeDailyRemaining = Math.max(0, FREE_DAILY_TOKENS - user.free_tokens_used_today);

  if (model.tier === "free") {
    if (freeMonthlyRemaining > 0 && freeDailyRemaining > 0) {
      return {
        allowed: true,
        statusCode: 200,
        billingMode: "free_quota",
      };
    }
    if (user.wallet_balance_micros > 0) {
      return {
        allowed: true,
        statusCode: 200,
        billingMode: "wallet",
      };
    }
    const reason =
      freeDailyRemaining <= 0
        ? "Daily free token limit (250,000 tokens) reached."
        : "Monthly free token allowance (1,000,000 tokens) used up.";
    return {
      allowed: false,
      statusCode: 402,
      billingMode: "blocked",
      errorCode: "free_quota_exhausted",
      errorMessage: `${reason} Top up from $0.99 (₹85) to continue immediately with zero auto-renewal.`,
    };
  }

  // Paid tier model requires positive wallet balance
  if (user.wallet_balance_micros > 0) {
    return {
      allowed: true,
      statusCode: 200,
      billingMode: "wallet",
    };
  }

  return {
    allowed: false,
    statusCode: 402,
    billingMode: "blocked",
    errorCode: "insufficient_balance",
    errorMessage: `Model '${model.name}' is a Paid Frontier model. Recharge your wallet from $0.99 (₹85) to unlock it.`,
  };
}

export function recordUsageAndCharge(params: {
  user: DbUser;
  model: DbModel;
  apiKey?: DbApiKey | null;
  source: "playground" | "api";
  promptTokens: number;
  completionTokens: number;
  billingMode: "free_quota" | "wallet";
  latencyMs: number;
}): { costMicros: number; billedMode: "free_quota" | "wallet"; updatedWalletMicros: number } {
  const db = getDb();
  const totalTokens = params.promptTokens + params.completionTokens;
  const now = new Date().toISOString();
  const logId = `log_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

  let costMicros = 0;
  let updatedWallet = params.user.wallet_balance_micros;

  if (params.billingMode === "free_quota") {
    const weightedTokens = Math.max(1, Math.round(totalTokens * params.model.token_multiplier));
    db.prepare(`
      UPDATE users
      SET free_tokens_used_month = free_tokens_used_month + ?,
          free_tokens_used_today = free_tokens_used_today + ?
      WHERE id = ?
    `).run(weightedTokens, weightedTokens, params.user.id);
  } else {
    costMicros = calculateCostMicros(params.model, params.promptTokens, params.completionTokens);
    // Atomic floor at 0 so concurrent requests never produce a negative wallet balance
    db.prepare(
      "UPDATE users SET wallet_balance_micros = MAX(0, wallet_balance_micros - ?) WHERE id = ?"
    ).run(costMicros, params.user.id);
    const fresh = db
      .prepare("SELECT wallet_balance_micros FROM users WHERE id = ?")
      .get(params.user.id) as { wallet_balance_micros: number } | undefined;
    updatedWallet = fresh?.wallet_balance_micros ?? 0;

    if (params.apiKey) {
      db.prepare("UPDATE api_keys SET spent_micros = spent_micros + ?, last_used_at = ? WHERE id = ?").run(
        costMicros,
        now,
        params.apiKey.id
      );
    }
  }

  if (params.apiKey && params.billingMode === "free_quota") {
    db.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").run(now, params.apiKey.id);
  }

  db.prepare(`
    INSERT INTO usage_logs (
      id, user_id, api_key_id, model_id, source, prompt_tokens, completion_tokens,
      total_tokens, cost_micros, billed_mode, latency_ms, status_code, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 200, ?)
  `).run(
    logId,
    params.user.id,
    params.apiKey?.id ?? null,
    params.model.id,
    params.source,
    params.promptTokens,
    params.completionTokens,
    totalTokens,
    costMicros,
    params.billingMode,
    params.latencyMs,
    now
  );

  return {
    costMicros,
    billedMode: params.billingMode,
    updatedWalletMicros: updatedWallet,
  };
}
