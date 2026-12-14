"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Check, Code2, Sparkles } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { AiVendorLogo } from "@/components/AiVendorLogo";
import {
  FREE_MONTHLY_TOKENS,
  MICROS_PER_USD,
  RECHARGE_PACKS,
  formatMoneyFromMicros,
  formatPer1MTokens,
} from "@/lib/config";

interface ModelItem {
  id: string;
  name: string;
  vendor: string;
  description: string;
  tier: "free" | "paid";
  type: string;
  context_window: number;
  capabilities: string[];
  input_price_per_1m_usd: number;
  output_price_per_1m_usd: number;
}

const HERO_MODELS = [
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", badge: "FREE", vendor: "Google" },
  { id: "claude-sonnet-4.5", label: "Claude Sonnet 4.5", badge: "$3/1M", vendor: "Anthropic" },
  { id: "gpt-5", label: "GPT-5", badge: "$1.25/1M", vendor: "OpenAI" },
  { id: "deepseek-r1", label: "DeepSeek R1", badge: "$0.55/1M", vendor: "DeepSeek" },
];

export default function HomePage() {
  const { user, currency, setAuthOpen, setTopupOpen } = useApp();
  const [models, setModels] = useState<ModelItem[]>([]);
  const [selectedTab, setSelectedTab] = useState<"all" | "free" | "paid">("all");
  const [heroModelIdx, setHeroModelIdx] = useState(0);
  const [codeTab, setCodeTab] = useState<"python" | "node" | "curl">("python");

  useEffect(() => {
    fetch("/api/models")
      .then((r) => r.json())
      .then((d: { models?: ModelItem[] }) => setModels(d.models || []))
      .catch(() => {});
  }, []);

  const filteredModels = models.filter((m) =>
    selectedTab === "all" ? true : m.tier === selectedTab
  );

  const activeHeroModel = HERO_MODELS[heroModelIdx] || HERO_MODELS[0];

  const codeSnippets = {
    python: `from openai import OpenAI

client = OpenAI(
    base_url="http://localhost:3000/v1",
    api_key="om_live_demo_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c"
)

res = client.chat.completions.create(
    model="${activeHeroModel.id}",
    messages=[{"role": "user", "content": "Explain quantum computing simply"}]
)
print(res.choices[0].message.content)`,
    node: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://localhost:3000/v1",
  apiKey: process.env.ONEPLACE_API_KEY,
});

const res = await client.chat.completions.create({
  model: "${activeHeroModel.id}",
  messages: [{ role: "user", content: "Write a clean rate limiter in TS" }],
});
console.log(res.choices[0].message.content);`,
    curl: `curl http://localhost:3000/v1/chat/completions \\
  -H "Authorization: Bearer om_live_demo_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"${activeHeroModel.id}","messages":[{"role":"user","content":"Hello!"}]}'`,
  };

  return (
    <div className="flex flex-col">
      {/* Centered Minimalist Editorial Hero */}
      <section className="relative pt-10 pb-4 sm:pt-20 sm:pb-6">
        <div className="animate-fade-up mx-auto max-w-4xl px-4 text-center sm:px-6">
          <p className="font-editorial italic text-lg sm:text-2xl text-[var(--text-muted)]">
            Every AI Model, in Perfect Rhythm.
          </p>

          <h1 className="mt-3 text-[2.6rem] font-bold tracking-[-0.04em] leading-[0.98] sm:text-6xl lg:text-7xl">
            Prompt Smarter,
            <br />
            Pay Smaller
          </h1>

          <p className="mx-auto mt-5 max-w-lg text-sm leading-relaxed text-[var(--text-muted)] sm:text-base">
            Access free and frontier AI models—GPT-5, Claude Sonnet 4.5, Gemini 2.5, DeepSeek R1—in
            one place. Start with {(FREE_MONTHLY_TOKENS / 1_000_000).toFixed(0)}M free tokens monthly
            or top up from $0.99 (₹85) anytime.
          </p>

          <div className="mt-7 flex flex-col items-stretch justify-center gap-2.5 sm:mt-8 sm:flex-row sm:items-center sm:gap-3">
            {user ? (
              <Link
                href="/playground"
                className="pill-outline inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 py-2.5 text-xs font-semibold uppercase tracking-wider"
              >
                Open Playground
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="pill-outline inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 py-2.5 text-xs font-semibold uppercase tracking-wider"
              >
                Try It For Free
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setTopupOpen(true)}
              className="pill-solid inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 py-2.5 text-xs font-semibold uppercase tracking-wider"
            >
              Top Up {currency === "INR" ? "₹85" : "$0.99"}
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          </div>
        </div>

        {/* Radiant Peach -> Rose Magenta -> Violet Aura + Floating Futuristic Device */}
        <div className="relative mt-8 flex min-h-[410px] items-center justify-center overflow-hidden px-4 py-8 sm:mt-10 sm:min-h-[490px] sm:py-10">
          <div className="hero-aurora animate-aurora pointer-events-none absolute inset-x-0 top-1/2 mx-auto h-[380px] max-w-5xl -translate-y-1/2 rounded-full" />

          {/* Left Floating Glass Metric Card */}
          <div className="surface-card animate-float-slow hidden lg:flex absolute left-[10%] top-16 -rotate-3 flex-col rounded-2xl px-4 py-3 shadow-xl">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Free Monthly Pool
            </span>
            <span className="mt-0.5 text-lg font-bold">1,000,000 tokens</span>
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
              Free OpenRouter & Fast Models • $0.00
            </span>
          </div>

          {/* Right Floating Glass Top-Up Card */}
          <div className="surface-card animate-float-reverse hidden lg:flex absolute right-[10%] bottom-16 rotate-3 flex-col rounded-2xl px-4 py-3 shadow-xl">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Micro Recharge
            </span>
            <span className="mt-0.5 text-lg font-bold">From $0.99 / ₹85</span>
            <span className="text-[11px] text-[var(--text-muted)]">
              UPI • Card • USDT • Zero lock-in
            </span>
          </div>

          {/* Futuristic Tilted Phone Mockup */}
          <div className="animate-float-slow relative z-10 w-[272px] sm:w-[320px] rotate-[-3deg] sm:rotate-[-4deg] transition-transform duration-500 hover:rotate-0">
            <div className="rounded-[44px] border-[6px] border-zinc-900 bg-zinc-950 p-2 shadow-[0_32px_90px_-16px_rgba(168,30,142,0.45)] ring-1 ring-white/25">
              {/* Screen */}
              <div className="relative flex h-[430px] flex-col justify-between overflow-hidden rounded-[36px] bg-gradient-to-b from-amber-100 via-rose-200 to-zinc-950 p-4 text-zinc-900">
                {/* Iridescent Orb Wallpaper */}
                <div className="pointer-events-none absolute -right-12 -top-10 h-56 w-56 rounded-full bg-gradient-to-br from-fuchsia-500 via-orange-400 to-amber-200 opacity-85 blur-xl" />
                <div className="pointer-events-none absolute -left-10 bottom-8 h-52 w-52 rounded-full bg-gradient-to-tr from-zinc-950 via-fuchsia-800/80 to-indigo-500/50 opacity-90 blur-xl" />

                {/* Dynamic Island */}
                <div className="relative z-10 mx-auto h-5 w-24 rounded-full bg-zinc-950" />

                {/* Interactive Model Switcher Inside Device */}
                <div className="relative z-10 my-auto space-y-2.5">
                  <div className="rounded-2xl bg-white/80 p-3 shadow-lg backdrop-blur-md">
                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      <span>Unified AI Studio</span>
                      <span className="text-emerald-600">Live</span>
                    </div>
                    <div className="mt-1 text-sm font-bold text-zinc-950">
                      {activeHeroModel.label}
                    </div>
                    <div className="text-[11px] text-zinc-600">
                      {activeHeroModel.vendor} •{" "}
                      <span className="font-semibold text-zinc-900">{activeHeroModel.badge}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {HERO_MODELS.map((m, idx) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setHeroModelIdx(idx)}
                        className={`rounded-xl px-2.5 py-2 text-left text-[10px] transition-all backdrop-blur-md ${
                          heroModelIdx === idx
                            ? "bg-zinc-950 text-white shadow-md"
                            : "bg-white/75 text-zinc-800 hover:bg-white"
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <AiVendorLogo vendor={m.vendor} modelId={m.id} size="sm" />
                          <span className="truncate font-semibold">{m.label}</span>
                        </div>
                        <div className="mt-0.5 pl-6 opacity-70">{m.badge}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Bottom Action inside Phone */}
                <Link
                  href={`/playground?model=${encodeURIComponent(activeHeroModel.id)}`}
                  className="relative z-10 flex items-center justify-between rounded-full bg-white/90 px-4 py-2.5 text-xs font-semibold text-zinc-950 shadow-md backdrop-blur-md hover:bg-white"
                >
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-fuchsia-600" />
                    Chat with {activeHeroModel.label.split(" ")[0]}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile/Tablet Quick Stat Cards (shown below hero device on < lg) */}
        <div className="mx-auto mt-2 grid max-w-md grid-cols-2 gap-2.5 px-4 lg:hidden">
          <div className="surface-card rounded-2xl p-3.5 text-left">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Free Monthly Pool
            </span>
            <div className="mt-0.5 text-sm font-bold sm:text-base">1M tokens</div>
            <div className="text-[10px] text-emerald-600 dark:text-emerald-400">$0.00 / mo</div>
          </div>
          <div className="surface-card rounded-2xl p-3.5 text-left">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Micro Recharge
            </span>
            <div className="mt-0.5 text-sm font-bold sm:text-base">
              From {currency === "INR" ? "₹85" : "$0.99"}
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">UPI • Card • Zero lock-in</div>
          </div>
        </div>
      </section>

      {/* Asymmetrical Editorial Statement + 3-Column Feature Strip (Matching Reference) */}
      <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-24">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <h2 className="text-4xl font-bold tracking-[-0.035em] leading-[1.05] sm:text-5xl">
              Designed to Power
              <br />
              Every AI{" "}
              <span className="font-editorial italic font-normal">With Less</span>
              <br />
              <span className="font-editorial italic font-normal">Friction</span>
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="text-sm leading-relaxed text-[var(--text-muted)] sm:text-base">
              Built for creators, students, and developers who want every top AI model in one clean
              workspace—without paying five separate $20/month subscriptions.
            </p>
          </div>
        </div>

        <div className="mt-14 grid gap-4 border-t border-[var(--border)] pt-10 md:grid-cols-3">
          <div className="surface-card rounded-2xl p-5 animate-fade-up stagger-1 transition-all duration-300 hover:-translate-y-1 hover:border-[var(--border-strong)]">
            <h3 className="text-sm font-bold tracking-tight">Smart Model Switching</h3>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)] sm:text-sm">
              Jump between GPT-5, Claude Sonnet 4.5, Gemini 2.5, DeepSeek R1, and Llama 4 inside a
              single chat—even compare two models side-by-side.
            </p>
          </div>
          <div className="surface-card rounded-2xl p-5 animate-fade-up stagger-2 transition-all duration-300 hover:-translate-y-1 hover:border-[var(--border-strong)]">
            <h3 className="text-sm font-bold tracking-tight">Micro Top-Up & Recharge</h3>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)] sm:text-sm">
              Start with 1,000,000 free tokens every month. When you need frontier models, recharge
              just $0.99 (₹85) via UPI, Card, or USDT with zero auto-renewal.
            </p>
          </div>
          <div className="surface-card rounded-2xl p-5 animate-fade-up stagger-3 transition-all duration-300 hover:-translate-y-1 hover:border-[var(--border-strong)]">
            <h3 className="text-sm font-bold tracking-tight">Unified API & Hard 402 Cap</h3>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)] sm:text-sm">
              One OpenAI & Anthropic-compatible `/v1` endpoint for Cursor, Cline, and Claude Code.
              Requests pause cleanly at HTTP 402—never surprise-billing your wallet.
            </p>
          </div>
        </div>
      </section>

      {/* Clean Model Directory Preview */}
      <section className="border-t border-[var(--border)] bg-[var(--bg-elevated)] py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="font-editorial italic text-lg text-[var(--text-muted)]">
                Curated Catalog
              </span>
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Free & Frontier Models in One Place
              </h2>
            </div>

            <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full border border-[var(--border)] bg-[var(--bg)] p-1 text-xs">
              {(["all", "free", "paid"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSelectedTab(tab)}
                  className={`whitespace-nowrap shrink-0 rounded-full px-3.5 py-1.5 font-medium capitalize transition-colors ${
                    selectedTab === tab
                      ? "bg-[var(--pill-bg)] text-[var(--pill-text)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {tab === "all" ? "All" : `${tab} Tier`}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredModels.slice(0, 9).map((m, idx) => (
              <div
                key={m.id}
                style={{ animationDelay: `${idx * 45}ms` }}
                className="surface-card animate-fade-up flex flex-col justify-between rounded-2xl p-5 transition-all duration-300 hover:-translate-y-1 hover:border-[var(--border-strong)] hover:shadow-lg"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AiVendorLogo vendor={m.vendor} modelId={m.id} size="md" />
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[var(--text-muted)]">
                          {m.vendor}
                        </div>
                        <h3 className="truncate text-base font-semibold tracking-tight">{m.name}</h3>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        m.tier === "free"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                          : "bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-300"
                      }`}
                    >
                      {m.tier}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
                    {m.description}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs">
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    {m.tier === "free"
                      ? "1M Free / mo"
                      : `${formatPer1MTokens(m.input_price_per_1m_usd, currency)}/${formatPer1MTokens(m.output_price_per_1m_usd, currency)} per 1M`}
                  </span>
                  <Link
                    href={`/playground?model=${encodeURIComponent(m.id)}`}
                    className="inline-flex items-center gap-1 font-semibold hover:underline"
                  >
                    Chat
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-8 text-center">
            <Link
              href="/models"
              className="pill-outline inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold uppercase tracking-wider"
            >
              Explore All {models.length || 20} Models
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Micro-Recharge Packs + Developer API */}
      <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
        <div className="text-center">
          <span className="font-editorial italic text-xl text-[var(--text-muted)]">
            Pay-As-You-Go Wallet
          </span>
          <h2 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
            Small Recharges. Zero Subscriptions.
          </h2>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {RECHARGE_PACKS.map((pack, idx) => (
            <div
              key={pack.id}
              style={{ animationDelay: `${idx * 65}ms` }}
              className={`surface-card animate-fade-up flex flex-col justify-between rounded-2xl p-5 transition-all duration-300 hover:-translate-y-1 hover:border-[var(--border-strong)] hover:shadow-lg ${
                pack.badge ? "border-fuchsia-500/45 shadow-lg shadow-fuchsia-500/5" : ""
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {pack.name}
                  </span>
                  {pack.badge && (
                    <span className="animate-shimmer rounded-full bg-gradient-to-r from-fuchsia-500 via-pink-500 to-orange-400 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                      {pack.badge}
                    </span>
                  )}
                </div>
                <div className="mt-2 text-3xl font-bold tracking-tight">
                  {formatMoneyFromMicros(Math.round(pack.priceUsd * MICROS_PER_USD), currency)}
                </div>
                <p className="mt-1.5 text-xs text-[var(--text-muted)]">{pack.description}</p>
                <ul className="mt-4 space-y-2 text-xs text-[var(--text-muted)]">
                  {pack.highlights.map((h) => (
                    <li key={h} className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={() => setTopupOpen(true)}
                className="pill-outline mt-6 w-full rounded-full py-2 text-xs font-semibold uppercase tracking-wider"
              >
                Recharge
              </button>
            </div>
          ))}
        </div>

        {/* Minimalist Developer Gateway Strip */}
        <div className="surface-card mt-14 overflow-hidden rounded-3xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:px-6 sm:py-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
              <Code2 className="h-4 w-4 text-fuchsia-500" />
              <span>Drop-In OpenAI & Anthropic API</span>
            </div>
            <div className="flex gap-1 rounded-full border border-[var(--border)] p-0.5 text-[11px]">
              {(["python", "node", "curl"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCodeTab(t)}
                  className={`rounded-full px-3 py-1 capitalize ${
                    codeTab === t
                      ? "bg-[var(--pill-bg)] text-[var(--pill-text)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <pre className="overflow-x-auto bg-zinc-950 p-4 sm:p-6 font-mono text-[11px] sm:text-xs leading-relaxed text-zinc-100">
            <code>{codeSnippets[codeTab]}</code>
          </pre>
        </div>
      </section>

      {/* Luminous Gradient Footer Aura (Matching Reference Bottom Bar) */}
      <footer className="relative overflow-hidden border-t border-[var(--border)]">
        <div className="footer-aurora px-4 py-8 text-white sm:px-6 sm:py-10">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 text-center sm:flex-row sm:text-left">
            <div>
              <div className="text-lg font-bold tracking-tight">OnePlace</div>
              <p className="text-xs text-white/85">
                Every free & paid AI model behind one futuristic studio and unified API.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-5 text-xs font-medium">
              <Link href="/playground" className="hover:underline">
                Playground
              </Link>
              <Link href="/models" className="hover:underline">
                Models
              </Link>
              <Link href="/wallet" className="hover:underline">
                Wallet & Top-Up
              </Link>
              <Link href="/dashboard" className="hover:underline">
                API Docs
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
