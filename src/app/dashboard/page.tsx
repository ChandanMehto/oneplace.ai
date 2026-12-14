"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Check,
  Copy,
  Download,
  KeyRound,
  Plus,
  Terminal,
  Trash2,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { formatMoneyFromMicros, formatNumber } from "@/lib/config";

interface ApiKeyItem {
  id: string;
  name: string;
  key_prefix: string;
  scopes: string;
  spend_limit_micros: number | null;
  spent_micros: number;
  active: number;
  last_used_at: string | null;
  created_at: string;
}

interface UsageData {
  summary: {
    total_requests: number;
    total_tokens: number;
    total_cost_micros: number;
    avg_latency_ms: number;
  };
  byModel: Array<{
    model_id: string;
    requests: number;
    tokens: number;
    cost_micros: number;
  }>;
  logs: Array<{
    id: string;
    model_id: string;
    source: string;
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    cost_micros: number;
    billed_mode: string;
    latency_ms: number;
    created_at: string;
  }>;
}

export default function DashboardPage() {
  const { user, currency, setAuthOpen } = useApp();
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [usage, setUsage] = useState<UsageData | null>(null);
  const [keyName, setKeyName] = useState("");
  const [spendLimitUsd, setSpendLimitUsd] = useState("");
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [toolTab, setToolTab] = useState<"cursor" | "claudecode" | "python">("cursor");

  const loadData = useCallback(async () => {
    if (!user) return;
    const [keysRes, usageRes] = await Promise.all([fetch("/api/keys"), fetch("/api/usage")]);
    if (keysRes.ok) {
      const kData = (await keysRes.json()) as { keys: ApiKeyItem[] };
      setKeys(kData.keys || []);
    }
    if (usageRes.ok) {
      const uData = (await usageRes.json()) as UsageData;
      setUsage(uData);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    Promise.all([fetch("/api/keys"), fetch("/api/usage")])
      .then(async ([keysRes, usageRes]) => {
        if (cancelled) return;
        if (keysRes.ok) {
          const kData = (await keysRes.json()) as { keys: ApiKeyItem[] };
          setKeys(kData.keys || []);
        }
        if (usageRes.ok) {
          const uData = (await usageRes.json()) as UsageData;
          setUsage(uData);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function createKey(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: keyName.trim() || "New API Key",
        spend_limit_usd: spendLimitUsd ? Number(spendLimitUsd) : null,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { api_key: { raw_key: string } };
      setNewlyCreatedKey(data.api_key.raw_key);
      setKeyName("");
      setSpendLimitUsd("");
      void loadData();
    }
  }

  async function toggleKey(id: string, active: boolean) {
    await fetch(`/api/keys/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !active }),
    });
    void loadData();
  }

  async function deleteKey(id: string) {
    await fetch(`/api/keys/${id}`, { method: "DELETE" });
    void loadData();
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <KeyRound className="mx-auto h-10 w-10 text-indigo-400" />
        <h1 className="mt-4 text-2xl font-bold">Developer API Keys & Usage Analytics</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Sign in to create API keys for Cursor, Cline, Claude Code, and inspect real-time token logs.
        </p>
        <button
          type="button"
          onClick={() => setAuthOpen(true)}
          className="mt-6 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white"
        >
          Sign In / Try Demo
        </button>
      </div>
    );
  }

  const maxModelTokens = Math.max(1, ...(usage?.byModel.map((m) => m.tokens) || [1]));

  const toolGuides = {
    cursor: `# Cursor / Cline / Continue Settings
Base URL: http://localhost:3000/v1
API Key:  ${newlyCreatedKey || "om_live_demo_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c"}
Models:   gpt-4o-mini, gemini-2.5-flash, claude-sonnet-4.5, deepseek-r1`,
    claudecode: `# Claude Code (Anthropic-Compatible Endpoint)
export ANTHROPIC_BASE_URL="http://localhost:3000"
export ANTHROPIC_API_KEY="${newlyCreatedKey || "om_live_demo_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c"}"
claude --model claude-sonnet-4.5`,
    python: `from openai import OpenAI
client = OpenAI(
    base_url="http://localhost:3000/v1",
    api_key="${newlyCreatedKey || "om_live_demo_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c"}"
)
print(client.models.list())`,
  };

  return (
    <div className="relative flex-1">
      <div className="hero-aurora pointer-events-none absolute inset-x-0 top-0 mx-auto h-52 max-w-4xl opacity-40" />
      <div className="relative mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-editorial italic text-lg text-[var(--text-muted)]">
            Developer Gateway
          </span>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">API Keys & Usage Analytics</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Manage API keys, connect coding agents, and inspect token spend across Playground & API.
          </p>
        </div>
        <a
          href="/api/usage/export"
          className="pill-outline inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold"
        >
          <Download className="h-4 w-4" />
          Export Usage CSV
        </a>
      </div>

      {/* Metrics */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Total Requests", value: formatNumber(usage?.summary.total_requests || 0) },
          { label: "Total Tokens", value: formatNumber(usage?.summary.total_tokens || 0) },
          {
            label: "Wallet Spend",
            value: formatMoneyFromMicros(usage?.summary.total_cost_micros || 0, currency),
          },
          {
            label: "Avg Latency",
            value: `${Math.round(usage?.summary.avg_latency_ms || 0)} ms`,
          },
        ].map((card) => (
          <div key={card.label} className="surface-card rounded-2xl p-5">
            <div className="text-xs text-[var(--text-muted)]">{card.label}</div>
            <div className="mt-1.5 text-2xl font-bold">{card.value}</div>
          </div>
        ))}
      </div>

      {/* API Keys + Integration Guide */}
      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        <div className="surface-card rounded-2xl p-4 sm:p-6 lg:col-span-7">
          <div className="flex items-center gap-2 font-semibold">
            <KeyRound className="h-4 w-4 text-indigo-400" />
            API Keys ({keys.length}/20)
          </div>

          <form onSubmit={(e) => void createKey(e)} className="mt-4 flex flex-col sm:flex-row flex-wrap gap-2">
            <input
              type="text"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              placeholder="Key name (e.g. Cursor IDE)"
              className="flex-1 min-w-0 sm:min-w-[160px] rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
            <input
              type="number"
              min={0.5}
              step={0.5}
              value={spendLimitUsd}
              onChange={(e) => setSpendLimitUsd(e.target.value)}
              placeholder="Cap $ (optional)"
              className="w-full sm:w-32 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Key
            </button>
          </form>

          {newlyCreatedKey && (
            <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
              <div className="font-semibold text-emerald-400">
                Copy your new API key now — it will not be shown again:
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-black/30 px-3 py-2 font-mono text-[11px]">
                <span className="truncate">{newlyCreatedKey}</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(newlyCreatedKey);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  className="shrink-0 text-emerald-400"
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          <div className="mt-4 space-y-2">
            {keys.map((k) => (
              <div
                key={k.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] px-3.5 py-2.5 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2 font-semibold">
                    <span>{k.name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] ${
                        k.active
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-zinc-500/20 text-zinc-400"
                      }`}
                    >
                      {k.active ? "Active" : "Paused"}
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                    {k.key_prefix}•••••••• • Spent{" "}
                    {formatMoneyFromMicros(k.spent_micros, currency)}
                    {k.spend_limit_micros
                      ? ` / ${formatMoneyFromMicros(k.spend_limit_micros, currency)} cap`
                      : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleKey(k.id, Boolean(k.active))}
                    className="rounded-lg border border-[var(--border)] px-2.5 py-1 hover:bg-white/5"
                  >
                    {k.active ? "Pause" : "Enable"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteKey(k.id)}
                    className="rounded-lg p-1 text-[var(--text-muted)] hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Coding Tools Integration */}
        <div className="surface-card rounded-2xl p-4 sm:p-6 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <Terminal className="h-4 w-4 text-emerald-400" />
              Connect Coding Agents
            </div>
            <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-lg bg-black/30 p-0.5 text-[11px]">
              {(["cursor", "claudecode", "python"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setToolTab(t)}
                  className={`rounded-md px-2 py-1 ${
                    toolTab === t ? "bg-indigo-600 text-white" : "text-[var(--text-muted)]"
                  }`}
                >
                  {t === "claudecode" ? "Claude Code" : t === "cursor" ? "Cursor / Cline" : "Python"}
                </button>
              ))}
            </div>
          </div>
          <pre className="mt-4 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 font-mono text-[11px] leading-relaxed text-emerald-300">
            <code>{toolGuides[toolTab]}</code>
          </pre>

          <div className="mt-5">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
              <Activity className="h-3.5 w-3.5 text-indigo-400" />
              Top Models Used
            </div>
            <div className="space-y-2">
              {(usage?.byModel || []).map((m) => (
                <div key={m.model_id} className="text-xs">
                  <div className="flex justify-between text-[11px]">
                    <span className="font-mono">{m.model_id}</span>
                    <span className="text-[var(--text-muted)]">
                      {formatNumber(m.tokens)} tok ({m.requests} req)
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full bg-indigo-500"
                      style={{ width: `${Math.round((m.tokens / maxModelTokens) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Request Logs */}
      <div className="surface-card mt-8 overflow-hidden rounded-2xl">
        <div className="border-b border-[var(--border)] px-5 py-3.5 font-semibold">
          Recent Request Logs
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="border-b border-[var(--border)] text-[var(--text-muted)]">
              <tr>
                <th className="whitespace-nowrap px-4 py-2.5">Model</th>
                <th className="whitespace-nowrap px-4 py-2.5">Source</th>
                <th className="whitespace-nowrap px-4 py-2.5">Tokens (In / Out)</th>
                <th className="whitespace-nowrap px-4 py-2.5">Billing</th>
                <th className="whitespace-nowrap px-4 py-2.5">Latency</th>
                <th className="whitespace-nowrap px-4 py-2.5">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {(usage?.logs || []).map((log) => (
                <tr key={log.id} className="hover:bg-white/[0.02]">
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono">{log.model_id}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 capitalize">{log.source}</td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    {formatNumber(log.prompt_tokens)} / {formatNumber(log.completion_tokens)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    {log.billed_mode === "free_quota" ? (
                      <span className="whitespace-nowrap rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-400">
                        Free Quota
                      </span>
                    ) : (
                      <span className="whitespace-nowrap font-medium">
                        {formatMoneyFromMicros(log.cost_micros, currency)}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[var(--text-muted)]">{log.latency_ms} ms</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[var(--text-muted)]">
                    {new Date(log.created_at).toLocaleTimeString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      </div>
    </div>
  );
}
