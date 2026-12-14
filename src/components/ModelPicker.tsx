"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Search, Sparkles } from "lucide-react";
import { AiVendorLogo } from "./AiVendorLogo";
import { useApp } from "./AppProvider";
import { formatPer1MTokens } from "@/lib/config";

export interface PickerModel {
  id: string;
  name: string;
  vendor: string;
  tier: "free" | "paid";
  type: string;
  context_window: number;
  capabilities?: string[];
  input_price_per_1m_usd: number;
  output_price_per_1m_usd: number;
  routing_mode?: "configured" | "public_relay" | "key_required";
  routing_provider?: string;
  target_model_id?: string;
}

export function ModelPicker({
  models,
  value,
  onChange,
  compact = false,
}: {
  models: PickerModel[];
  value: string;
  onChange: (modelId: string) => void;
  compact?: boolean;
}) {
  const { currency } = useApp();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | "free" | "paid" | "reasoning">("all");
  const [visibleLimit, setVisibleLimit] = useState(120);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selected = models.find((m) => m.id === value) || models[0];

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    if (open) {
      document.addEventListener("mousedown", handleOutside);
      document.addEventListener("keydown", handleKey);
      setTimeout(() => searchInputRef.current?.focus(), 20);
    }
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const filtered = models.filter((m) => {
    if (tab === "free" && m.tier !== "free") return false;
    if (tab === "paid" && m.tier !== "paid") return false;
    if (tab === "reasoning" && m.type !== "reasoning" && !m.capabilities?.includes("reasoning")) {
      return false;
    }
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.vendor.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const freeCount = models.filter((m) => m.tier === "free").length;
  const paidCount = models.filter((m) => m.tier === "paid").length;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg)] transition-all hover:border-[var(--border-strong)] ${
          compact ? "px-2.5 py-1.5 text-xs" : "px-3 py-1.5 text-xs sm:text-sm"
        }`}
      >
        {selected ? (
          <>
            <AiVendorLogo vendor={selected.vendor} modelId={selected.id} size="sm" />
            <span className="max-w-[120px] sm:max-w-[190px] truncate font-semibold">
              {selected.name}
            </span>
            <span
              className={`hidden sm:inline-block rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                selected.tier === "free"
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                  : "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300"
              }`}
            >
              {selected.tier === "free"
                ? "FREE"
                : `${formatPer1MTokens(selected.output_price_per_1m_usd, currency)}/1M`}
            </span>
          </>
        ) : (
          <span>Select model</span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-[90] bg-black/25 backdrop-blur-[1px] sm:hidden"
            onClick={() => setOpen(false)}
          />
          <div className="animate-scale-in fixed inset-x-3 top-20 z-[100] flex max-h-[76dvh] flex-col overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-white shadow-[0_24px_60px_-12px_rgba(15,23,42,0.28)] dark:bg-[#11131d] dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.75)] sm:inset-x-auto sm:absolute sm:left-0 sm:top-full sm:mt-2 sm:max-h-none sm:w-[410px]">
          <div className="border-b border-[var(--border)] p-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${models.length} AI models...`}
                className="w-full rounded-full border border-[var(--border)] bg-[var(--bg)] py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[var(--border-strong)]"
              />
            </div>

            <div className="no-scrollbar mt-2.5 flex items-center gap-1 overflow-x-auto text-[11px]">
              {[
                { id: "all" as const, label: `All (${models.length})` },
                { id: "free" as const, label: `Free (${freeCount})` },
                { id: "paid" as const, label: `Paid (${paidCount})` },
                { id: "reasoning" as const, label: "Reasoning" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`whitespace-nowrap shrink-0 rounded-full px-2.5 py-1 font-medium transition-colors ${
                    tab === t.id
                      ? "bg-[var(--pill-bg)] text-[var(--pill-text)]"
                      : "text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-1.5 sm:max-h-80 sm:flex-none">
            {filtered.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                No matching models found.
              </div>
            ) : (
              <>
                {filtered.slice(0, visibleLimit).map((m) => {
                  const isSelected = m.id === selected?.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onChange(m.id);
                        setOpen(false);
                        setQuery("");
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-2xl px-2.5 py-2 text-left transition-colors ${
                        isSelected
                          ? "bg-[var(--bg-subtle)] ring-1 ring-[var(--border-strong)]"
                          : "hover:bg-[var(--bg-subtle)]"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <AiVendorLogo vendor={m.vendor} modelId={m.id} size="md" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-semibold">{m.name}</span>
                            {m.type === "reasoning" && (
                              <Sparkles className="h-3 w-3 shrink-0 text-fuchsia-500" />
                            )}
                          </div>
                          <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                            {m.vendor} • {(m.context_window / 1000).toLocaleString()}K ctx
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                            m.tier === "free"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                              : "bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-300"
                          }`}
                        >
                          {m.tier === "free"
                            ? "FREE"
                            : `${formatPer1MTokens(m.input_price_per_1m_usd, currency)}/${formatPer1MTokens(m.output_price_per_1m_usd, currency)}`}
                        </span>
                        {isSelected && <Check className="h-3.5 w-3.5 text-emerald-600" />}
                      </div>
                    </button>
                  );
                })}
                {filtered.length > visibleLimit && (
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((n) => n + 150)}
                    className="mt-1 w-full rounded-2xl border border-[var(--border)] py-2 text-center text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]"
                  >
                    Load more ({filtered.length - visibleLimit} remaining)
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        </>
      )}
    </div>
  );
}
