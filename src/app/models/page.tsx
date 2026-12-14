"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Check, Copy, Search } from "lucide-react";
import { AiVendorLogo } from "@/components/AiVendorLogo";
import { useApp } from "@/components/AppProvider";
import { formatPer1MTokens } from "@/lib/config";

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
  token_multiplier: number;
}

export default function ModelsPage() {
  const { currency } = useApp();
  const [models, setModels] = useState<ModelItem[]>([]);
  const [search, setSearch] = useState("");
  const [tierFilter, setTierFilter] = useState<"all" | "free" | "paid">("all");
  const [vendorFilter, setVendorFilter] = useState("all");
  const [capFilter, setCapFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"default" | "cheapest" | "context">("default");
  const [limit, setLimit] = useState(36);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/models")
      .then((r) => r.json())
      .then((d: { models?: ModelItem[] }) => setModels(d.models || []))
      .catch(() => {});
  }, []);

  const vendors = ["all", ...Array.from(new Set(models.map((m) => m.vendor)))];

  const filtered = models
    .filter((m) => {
      if (tierFilter !== "all" && m.tier !== tierFilter) return false;
      if (vendorFilter !== "all" && m.vendor !== vendorFilter) return false;
      if (capFilter !== "all" && !m.capabilities.includes(capFilter)) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          m.name.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q) ||
          m.vendor.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === "cheapest") return a.output_price_per_1m_usd - b.output_price_per_1m_usd;
      if (sortBy === "context") return b.context_window - a.context_window;
      return 0;
    });

  const visible = filtered.slice(0, limit);

  function copyId(id: string) {
    void navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  return (
    <div className="relative flex-1">
      <div className="hero-aurora animate-aurora pointer-events-none absolute inset-x-0 top-0 mx-auto h-56 max-w-4xl opacity-45" />
      <div className="relative mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <div className="animate-fade-up">
          <span className="font-editorial italic text-lg text-[var(--text-muted)]">
            OpenRouter & Direct Catalog
          </span>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
            All Free & Paid AI Models ({filtered.length})
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            Free models draw from your 1M monthly free token allowance. Paid models unlock with any wallet recharge from $0.99.
          </p>
        </div>

        {/* Filters */}
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative w-full sm:flex-1 sm:min-w-[220px]">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by model name, id, vendor, or capability..."
              className="w-full rounded-full border border-[var(--border)] bg-[var(--bg-card)] py-2 pl-10 pr-4 text-sm outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          <div className="flex w-full sm:w-fit rounded-full border border-[var(--border)] bg-[var(--bg-card)] p-1 text-xs">
            {(["all", "free", "paid"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTierFilter(t)}
                className={`flex-1 sm:flex-none whitespace-nowrap rounded-full px-3.5 py-1.5 font-medium capitalize transition-colors ${
                  tierFilter === t
                    ? "bg-[var(--pill-bg)] text-[var(--pill-text)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid w-full sm:w-auto grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <select
              value={capFilter}
              onChange={(e) => setCapFilter(e.target.value)}
              className="w-full sm:w-auto rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3.5 py-2 text-xs outline-none"
            >
              <option value="all">All Capabilities</option>
              <option value="reasoning">Reasoning</option>
              <option value="vision">Vision</option>
              <option value="tools">Tool Calling</option>
            </select>

            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="w-full sm:w-auto rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3.5 py-2 text-xs outline-none"
            >
              {vendors.map((v) => (
                <option key={v} value={v}>
                  {v === "all" ? "All Vendors" : v}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "default" | "cheapest" | "context")}
              className="col-span-2 sm:col-span-1 w-full sm:w-auto rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3.5 py-2 text-xs outline-none"
            >
              <option value="default">Featured</option>
              <option value="cheapest">Cheapest First</option>
              <option value="context">Largest Context</option>
            </select>
          </div>
        </div>

        {/* Grid */}
        {visible.length === 0 ? (
          <div className="surface-card mt-8 rounded-3xl p-10 text-center text-sm text-[var(--text-muted)]">
            No models match your current filters. Try clearing your search query.
          </div>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {visible.map((m) => (
              <div
                key={m.id}
                className="surface-card animate-fade-up flex flex-col justify-between rounded-2xl p-5 transition-all hover:-translate-y-0.5 hover:border-[var(--border-strong)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AiVendorLogo vendor={m.vendor} modelId={m.id} size="lg" />
                      <div className="min-w-0">
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">
                          {m.vendor}
                        </span>
                        <h2 className="truncate text-base font-semibold tracking-tight">{m.name}</h2>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        m.tier === "free"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                          : "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300"
                      }`}
                    >
                      {m.tier}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => copyId(m.id)}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    <span className="max-w-[165px] sm:max-w-[200px] truncate">{m.id}</span>
                    {copiedId === m.id ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>

                  <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
                    {m.description}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                      {(m.context_window / 1000).toLocaleString()}K ctx
                    </span>
                    {m.capabilities.map((cap) => (
                      <span
                        key={cap}
                        className="rounded-full border border-[var(--border)] px-2.5 py-0.5 text-[10px] capitalize text-[var(--text-muted)]"
                      >
                        {cap}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3">
                  <div className="text-xs">
                    {m.tier === "free" ? (
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        Free Quota ({m.token_multiplier}x)
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)]">
                        <strong className="text-[var(--text)]">
                          {formatPer1MTokens(m.input_price_per_1m_usd, currency)}
                        </strong>{" "}
                        /{" "}
                        <strong className="text-[var(--text)]">
                          {formatPer1MTokens(m.output_price_per_1m_usd, currency)}
                        </strong>{" "}
                        per 1M
                      </span>
                    )}
                  </div>

                  <Link
                    href={`/playground?model=${encodeURIComponent(m.id)}`}
                    className="pill-solid inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[11px] font-semibold"
                  >
                    Try Now
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {filtered.length > limit && (
          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => setLimit((l) => l + 36)}
              className="pill-outline rounded-full px-6 py-2.5 text-xs font-semibold uppercase tracking-wider"
            >
              Show More ({filtered.length - limit} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
