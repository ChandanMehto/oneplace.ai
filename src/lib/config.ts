export const PLATFORM_NAME = "OmniModel";
export const PLATFORM_TAGLINE = "One Platform & Unified API for Every Free and Paid AI Model";
export const API_KEY_PREFIX = "om_live_";

// 1 USD = 1,000,000 micro-dollars (integer arithmetic avoids floating-point drift)
export const MICROS_PER_USD = 1_000_000;
export const USD_TO_INR = 85;

// Free tier allowances (inspired by freemodel.in's non-expiring monthly free quota + hard daily cap)
export const FREE_MONTHLY_TOKENS = 1_000_000;
export const FREE_DAILY_TOKENS = 250_000;
export const FREE_RPM_LIMIT = 30;
export const PAID_RPM_LIMIT = 120;

export interface RechargePack {
  id: string;
  name: string;
  badge?: string;
  priceUsd: number;
  bonusPct: number;
  creditUsd: number;
  description: string;
  highlights: string[];
}

export const RECHARGE_PACKS: RechargePack[] = [
  {
    id: "micro-1",
    name: "Micro Recharge",
    priceUsd: 0.99,
    bonusPct: 0,
    creditUsd: 0.99,
    description: "Pay a tiny amount to unlock all paid frontier models right away.",
    highlights: ["Unlocks all 24+ paid models", "No expiry or auto-renewal", "Up to ~600K standard tokens"],
  },
  {
    id: "starter-3",
    name: "Starter Top-Up",
    badge: "Popular",
    priceUsd: 2.99,
    bonusPct: 5,
    creditUsd: 3.15,
    description: "Best for daily coding, study, and multi-model chats.",
    highlights: ["Includes +5% bonus credit", "Works in Web Chat & API", "120 RPM priority routing"],
  },
  {
    id: "builder-7",
    name: "Builder Pack",
    badge: "Best Value",
    priceUsd: 6.99,
    bonusPct: 10,
    creditUsd: 7.69,
    description: "Built for Cursor, Cline, Claude Code, and heavy agents.",
    highlights: ["Includes +10% bonus credit", "Long-horizon SSE streaming", "20 active API keys"],
  },
  {
    id: "pro-20",
    name: "Pro Scale",
    priceUsd: 19.99,
    bonusPct: 15,
    creditUsd: 22.99,
    description: "High-volume prepaid pool for teams and production apps.",
    highlights: ["Includes +15% bonus credit", "Full CSV usage exports", "Hard 402 cap protection"],
  },
];

export type Currency = "USD" | "INR";

export function formatMoneyFromMicros(micros: number, currency: Currency = "INR"): string {
  const usd = micros / MICROS_PER_USD;
  if (currency === "INR") {
    const inr = usd * USD_TO_INR;
    return `₹${Math.abs(inr) > 0 && Math.abs(inr) < 1 ? inr.toFixed(2) : inr.toFixed(inr % 1 === 0 ? 0 : 2)}`;
  }
  if (Math.abs(usd) > 0 && Math.abs(usd) < 0.01) {
    return `$${usd.toFixed(4)}`;
  }
  return `$${usd.toFixed(2)}`;
}

export function formatPer1MTokens(usdPer1m: number, currency: Currency = "INR"): string {
  if (usdPer1m === 0) return currency === "INR" ? "₹0" : "$0";
  if (currency === "INR") {
    const inr = usdPer1m * USD_TO_INR;
    return `₹${inr < 10 ? inr.toFixed(2) : inr.toFixed(0)}`;
  }
  return `$${usdPer1m < 0.1 ? usdPer1m.toFixed(3) : usdPer1m.toFixed(2)}`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}
