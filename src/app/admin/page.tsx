"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Coins, KeyRound, RefreshCw, Search, Server, Shield, Users } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { formatMoneyFromMicros, formatNumber } from "@/lib/config";

interface ProviderItem {
  provider: string;
  label: string;
  base_url: string;
  has_key: boolean;
  masked_key: string;
  enabled: boolean;
}

interface AdminModel {
  id: string;
  name: string;
  vendor: string;
  tier: "free" | "paid";
  input_price_per_1m_usd: number;
  output_price_per_1m_usd: number;
  upstream_provider: string;
  upstream_model_id: string;
  enabled: number;
}

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  wallet_balance_micros: number;
  free_tokens_used_month: number;
}

export default function AdminPage() {
  const { user, currency, setAuthOpen } = useApp();
  const [providers, setProviders] = useState<ProviderItem[]>([]);
  const [models, setModels] = useState<AdminModel[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [stats, setStats] = useState<{
    total_users: number;
    total_topups_micros: number;
    total_tokens: number;
    total_requests: number;
  } | null>(null);

  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [testStatus, setTestStatus] = useState<Record<string, { ok: boolean; details: string }>>({});
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [markupPct, setMarkupPct] = useState("10");
  const [modelSearch, setModelSearch] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const loadAdmin = useCallback(async () => {
    if (!user || user.role !== "admin") return;
    const [pRes, mRes, uRes] = await Promise.all([
      fetch("/api/admin/providers"),
      fetch("/api/admin/models"),
      fetch("/api/admin/users"),
    ]);
    if (pRes.ok) {
      const pd = (await pRes.json()) as { providers: ProviderItem[] };
      setProviders(pd.providers || []);
    }
    if (mRes.ok) {
      const md = (await mRes.json()) as { models: AdminModel[] };
      setModels(md.models || []);
    }
    if (uRes.ok) {
      const ud = (await uRes.json()) as {
        users: AdminUser[];
        stats: {
          total_users: number;
          total_topups_micros: number;
          total_tokens: number;
          total_requests: number;
        };
      };
      setUsers(ud.users || []);
      setStats(ud.stats);
    }
  }, [user]);

  useEffect(() => {
    if (!user || user.role !== "admin") return;
    let cancelled = false;
    Promise.all([
      fetch("/api/admin/providers"),
      fetch("/api/admin/models"),
      fetch("/api/admin/users"),
    ])
      .then(async ([pRes, mRes, uRes]) => {
        if (cancelled) return;
        if (pRes.ok) {
          const pd = (await pRes.json()) as { providers: ProviderItem[] };
          setProviders(pd.providers || []);
        }
        if (mRes.ok) {
          const md = (await mRes.json()) as { models: AdminModel[] };
          setModels(md.models || []);
        }
        if (uRes.ok) {
          const ud = (await uRes.json()) as {
            users: AdminUser[];
            stats: {
              total_users: number;
              total_topups_micros: number;
              total_tokens: number;
              total_requests: number;
            };
          };
          setUsers(ud.users || []);
          setStats(ud.stats);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function saveProviderKey(provider: string) {
    const apiKey = keyDrafts[provider];
    if (apiKey === undefined) return;
    const res = await fetch("/api/admin/providers", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, api_key: apiKey, enabled: true }),
    });
    if (res.ok) {
      setNotice(`Saved upstream API key for ${provider}.`);
      setKeyDrafts((prev) => {
        const copy = { ...prev };
        delete copy[provider];
        return copy;
      });
      void loadAdmin();
    }
  }

  async function testProvider(provider: string) {
    setTestingProvider(provider);
    try {
      const res = await fetch("/api/admin/providers/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, api_key: keyDrafts[provider] }),
      });
      const data = (await res.json()) as { ok: boolean; details: string };
      setTestStatus((prev) => ({ ...prev, [provider]: data }));
    } finally {
      setTestingProvider(null);
    }
  }

  async function syncOpenRouter() {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/models/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markup_pct: Number(markupPct || 0) }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        synced?: number;
        freeCount?: number;
        paidCount?: number;
        error?: string;
      };
      if (res.ok) {
        setNotice(
          `Synced ${data.synced} live OpenRouter models (${data.freeCount} Free + ${data.paidCount} Paid) with ${markupPct}% markup.`
        );
        void loadAdmin();
      } else {
        setNotice(data.error || "Sync failed.");
      }
    } finally {
      setSyncing(false);
    }
  }

  async function updateModel(id: string, patch: Partial<{ enabled: boolean; tier: "free" | "paid" }>) {
    await fetch("/api/admin/models", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...patch }),
    });
    void loadAdmin();
  }

  async function grantCredit(userId: string, amountUsd: number) {
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId, credit_usd: amountUsd, note: "Admin Grant" }),
    });
    if (res.ok) {
      setNotice(`Granted $${amountUsd.toFixed(2)} wallet credit.`);
      void loadAdmin();
    }
  }

  if (!user || user.role !== "admin") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <Shield className="mx-auto h-10 w-10 text-fuchsia-500" />
        <h1 className="mt-4 text-2xl font-bold">Platform Admin Console</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Sign in with an Admin account (click &quot;1-Click Admin&quot; in the Sign In modal) to configure OpenRouter & upstream keys, sync 450+ models, and manage user credits.
        </p>
        <button
          type="button"
          onClick={() => setAuthOpen(true)}
          className="pill-solid mt-6 rounded-full px-6 py-2.5 text-xs font-semibold uppercase tracking-wider"
        >
          Sign In as Admin
        </button>
      </div>
    );
  }

  const filteredModels = models.filter((m) => {
    if (!modelSearch.trim()) return true;
    const q = modelSearch.toLowerCase();
    return (
      m.name.toLowerCase().includes(q) ||
      m.id.toLowerCase().includes(q) ||
      m.vendor.toLowerCase().includes(q)
    );
  });

  return (
    <div className="relative flex-1">
      <div className="hero-aurora pointer-events-none absolute inset-x-0 top-0 mx-auto h-52 max-w-4xl opacity-40" />
      <div className="relative mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="font-editorial italic text-lg text-[var(--text-muted)]">
              Control Center
            </span>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Admin Console</h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Connect OpenRouter to unlock 450+ live Free & Paid models, test API keys, and manage user balances.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-xs">
              <span className="text-[var(--text-muted)]">Markup %</span>
              <input
                type="number"
                min={0}
                max={200}
                value={markupPct}
                onChange={(e) => setMarkupPct(e.target.value)}
                className="w-12 bg-transparent font-semibold outline-none"
              />
            </label>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void syncOpenRouter()}
              className="pill-solid inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-5 py-2 text-xs font-semibold uppercase tracking-wider disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing..." : "Sync All OpenRouter Models"}
            </button>
          </div>
        </div>

        {notice && (
          <div className="animate-fade-up mt-4 flex items-center gap-2 rounded-2xl border border-emerald-600/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-400">
            <Check className="h-4 w-4 shrink-0" />
            {notice}
          </div>
        )}

        {/* Stats */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="surface-card rounded-2xl p-5">
            <div className="text-xs text-[var(--text-muted)]">Total Users</div>
            <div className="mt-1 text-2xl font-bold">{stats?.total_users || 0}</div>
          </div>
          <div className="surface-card rounded-2xl p-5">
            <div className="text-xs text-[var(--text-muted)]">Total Recharges</div>
            <div className="mt-1 text-2xl font-bold text-emerald-700 dark:text-emerald-400">
              {formatMoneyFromMicros(stats?.total_topups_micros || 0, currency)}
            </div>
          </div>
          <div className="surface-card rounded-2xl p-5">
            <div className="text-xs text-[var(--text-muted)]">Total Tokens Served</div>
            <div className="mt-1 text-2xl font-bold">{formatNumber(stats?.total_tokens || 0)}</div>
          </div>
          <div className="surface-card rounded-2xl p-5">
            <div className="text-xs text-[var(--text-muted)]">Total Requests</div>
            <div className="mt-1 text-2xl font-bold">{formatNumber(stats?.total_requests || 0)}</div>
          </div>
        </div>

        {/* Upstream Provider Keys */}
        <div className="surface-card mt-8 rounded-3xl p-4 sm:p-6">
          <div className="flex items-center gap-2 font-semibold">
            <KeyRound className="h-4 w-4 text-fuchsia-500" />
            Upstream AI Provider Keys
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Paste one OpenRouter key below to power all Free (`:free`) and Paid models across OpenAI, Anthropic, Google, DeepSeek, xAI, and Meta—or add direct provider keys.
          </p>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {providers.map((p) => {
              const tStatus = testStatus[p.provider];
              return (
                <div key={p.provider} className="rounded-2xl border border-[var(--border)] p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{p.label}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        p.has_key
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                          : "bg-[var(--bg-subtle)] text-[var(--text-muted)]"
                      }`}
                    >
                      {p.has_key ? `Live (${p.masked_key})` : "Not Set"}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-[var(--text-muted)]">{p.base_url}</div>
                  <div className="mt-3 flex flex-wrap sm:flex-nowrap gap-2">
                    <input
                      type="password"
                      value={keyDrafts[p.provider] ?? ""}
                      onChange={(e) =>
                        setKeyDrafts((prev) => ({ ...prev, [p.provider]: e.target.value }))
                      }
                      placeholder={p.has_key ? "Paste new key to replace..." : "Paste API key..."}
                      className="min-w-0 w-full sm:w-auto flex-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs outline-none focus:border-[var(--border-strong)]"
                    />
                    <button
                      type="button"
                      disabled={testingProvider === p.provider}
                      onClick={() => void testProvider(p.provider)}
                      className="pill-outline rounded-full px-3 py-1.5 font-medium"
                    >
                      {testingProvider === p.provider ? "..." : "Test"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void saveProviderKey(p.provider)}
                      className="pill-solid rounded-full px-3.5 py-1.5 font-semibold"
                    >
                      Save
                    </button>
                  </div>
                  {tStatus && (
                    <div
                      className={`mt-2 text-[11px] ${
                        tStatus.ok
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {tStatus.details}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Model Tier & Pricing Control */}
        <div className="surface-card mt-8 overflow-hidden rounded-3xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
            <div className="flex items-center gap-2 font-semibold">
              <Server className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Model Catalog Management ({filteredModels.length} / {models.length})
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder="Filter models..."
                className="w-full rounded-full border border-[var(--border)] bg-[var(--bg)] py-1.5 pl-8 pr-3 text-xs outline-none"
              />
            </div>
          </div>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="sticky top-0 border-b border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                <tr>
                  <th className="whitespace-nowrap px-4 py-2.5">Model</th>
                  <th className="whitespace-nowrap px-4 py-2.5">Vendor</th>
                  <th className="whitespace-nowrap px-4 py-2.5">Upstream</th>
                  <th className="whitespace-nowrap px-4 py-2.5">In / Out ($/1M)</th>
                  <th className="whitespace-nowrap px-4 py-2.5">Tier</th>
                  <th className="whitespace-nowrap px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filteredModels.slice(0, 120).map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold">{m.name}</div>
                      <div className="font-mono text-[10px] text-[var(--text-muted)]">{m.id}</div>
                    </td>
                    <td className="px-4 py-2.5">{m.vendor}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
                      {m.upstream_provider}
                    </td>
                    <td className="px-4 py-2.5">
                      ${m.input_price_per_1m_usd} / ${m.output_price_per_1m_usd}
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          void updateModel(m.id, { tier: m.tier === "free" ? "paid" : "free" })
                        }
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                          m.tier === "free"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                            : "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300"
                        }`}
                      >
                        {m.tier}
                      </button>
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => void updateModel(m.id, { enabled: !m.enabled })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] ${
                          m.enabled
                            ? "border-emerald-600/30 text-emerald-700 dark:text-emerald-400"
                            : "border-rose-500/30 text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {m.enabled ? "Enabled" : "Disabled"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Users & Credit Grants */}
        <div className="surface-card mt-8 overflow-hidden rounded-3xl">
          <div className="flex items-center gap-2 border-b border-[var(--border)] px-5 py-3.5 font-semibold">
            <Users className="h-4 w-4 text-fuchsia-500" />
            Users & Wallet Grants
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead className="border-b border-[var(--border)] text-[var(--text-muted)]">
                <tr>
                  <th className="whitespace-nowrap px-4 py-2.5">User</th>
                  <th className="whitespace-nowrap px-4 py-2.5">Role</th>
                  <th className="whitespace-nowrap px-4 py-2.5">Wallet Balance</th>
                  <th className="whitespace-nowrap px-4 py-2.5">Free Tokens Used (Mo)</th>
                  <th className="whitespace-nowrap px-4 py-2.5">Quick Grant</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold">{u.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{u.email}</div>
                    </td>
                    <td className="px-4 py-2.5 uppercase">{u.role}</td>
                    <td className="px-4 py-2.5 font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatMoneyFromMicros(u.wallet_balance_micros, currency)}
                    </td>
                    <td className="px-4 py-2.5">{formatNumber(u.free_tokens_used_month)}</td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => void grantCredit(u.id, 1)}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-emerald-600/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20"
                      >
                        <Coins className="h-3 w-3" />
                        +$1.00 Credit
                      </button>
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
