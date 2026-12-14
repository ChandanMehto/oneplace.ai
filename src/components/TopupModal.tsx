"use client";

import { useState } from "react";
import { Check, Lock, Phone, ShieldCheck, Wallet, X } from "lucide-react";
import { useApp } from "./AppProvider";
import { MICROS_PER_USD, RECHARGE_PACKS, USD_TO_INR, formatMoneyFromMicros } from "@/lib/config";
import { runCashfreeCheckout } from "@/lib/cashfree-client";

export function TopupModal() {
  const { topupOpen, setTopupOpen, user, currency, refreshUser, setAuthOpen } = useApp();
  const [selectedPackId, setSelectedPackId] = useState<string>("micro-1");
  const [customUsd, setCustomUsd] = useState<string>("1.50");
  const [customInr, setCustomInr] = useState<string>("99");
  const [useCustom, setUseCustom] = useState(false);
  const [phone, setPhone] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  if (!topupOpen) return null;

  const selectedPack = RECHARGE_PACKS.find((p) => p.id === selectedPackId);
  const payableInr = useCustom
    ? currency === "INR"
      ? Math.max(1, Math.round(Number(customInr || 0) * 100) / 100)
      : Math.max(1, Math.round(Number(customUsd || 0) * USD_TO_INR * 100) / 100)
    : Math.max(1, Math.round((selectedPack?.priceUsd || 0.99) * USD_TO_INR * 100) / 100);

  async function handleTopup() {
    if (!user) {
      setTopupOpen(false);
      setAuthOpen(true);
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await runCashfreeCheckout({
        packId: useCustom ? undefined : selectedPackId,
        customAmountUsd: useCustom && currency === "USD" ? Number(customUsd) : undefined,
        customAmountInr: useCustom && currency === "INR" ? Number(customInr) : undefined,
        customerPhone: phone,
      });
      await refreshUser();
      setStatusMsg({
        type: res.paid ? "ok" : "err",
        text: res.message,
      });
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Cashfree checkout failed.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handlePromo() {
    if (!user || !promoCode.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/wallet/promo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: promoCode.trim() }),
      });
      const data = (await res.json()) as { error?: string; bonus_micros?: number };
      if (!res.ok) {
        setStatusMsg({ type: "err", text: data.error || "Could not redeem promo." });
        return;
      }
      await refreshUser();
      setPromoCode("");
      setStatusMsg({
        type: "ok",
        text: `Promo redeemed! +${formatMoneyFromMicros(data.bonus_micros || 0, currency)} added.`,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4 backdrop-blur-md">
      <div className="surface-card animate-scale-in relative max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-3xl p-4 sm:p-6 shadow-2xl">
        <button
          type="button"
          onClick={() => setTopupOpen(false)}
          className="absolute right-4 top-4 rounded-full p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-tr from-fuchsia-500 to-orange-400 text-white">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight">Instant Micro Top-Up</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Secured by Cashfree Payments — UPI, Cards, Netbanking & Wallets. Zero auto-renewal.
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {RECHARGE_PACKS.map((pack) => {
            const active = !useCustom && selectedPackId === pack.id;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => {
                  setUseCustom(false);
                  setSelectedPackId(pack.id);
                }}
                className={`rounded-2xl border p-3.5 text-left transition-all ${
                  active
                    ? "border-fuchsia-500 bg-fuchsia-500/10"
                    : "border-[var(--border)] hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{pack.name}</span>
                  {pack.bonusPct > 0 && (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                      +{pack.bonusPct}%
                    </span>
                  )}
                </div>
                <div className="mt-1 text-xl font-bold">
                  {formatMoneyFromMicros(Math.round(pack.priceUsd * MICROS_PER_USD), currency)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Credits {formatMoneyFromMicros(Math.round(pack.creditUsd * MICROS_PER_USD), currency)}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-3 rounded-2xl border border-[var(--border)] p-3.5">
          <label className="flex items-center justify-between text-xs font-medium">
            <span className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={useCustom}
                onChange={(e) => setUseCustom(e.target.checked)}
                className="accent-fuchsia-500"
              />
              {currency === "INR"
                ? "Custom Rupees Recharge (min ₹49)"
                : `Custom Micro Amount (min $0.50 / ₹${Math.round(0.5 * USD_TO_INR)})`}
            </span>
            <span className="text-[var(--text-muted)]">{currency}</span>
          </label>
          {useCustom && currency === "INR" && (
            <div className="mt-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">₹</span>
                <input
                  type="number"
                  min={49}
                  max={50000}
                  step={1}
                  value={customInr}
                  onChange={(e) => setCustomInr(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-sm outline-none"
                />
                <span className="whitespace-nowrap text-xs text-[var(--text-muted)]">
                  ≈ ${(Number(customInr || 0) / USD_TO_INR).toFixed(2)}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[49, 99, 199, 499].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setCustomInr(String(amt))}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      Number(customInr) === amt
                        ? "border-fuchsia-500 bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300"
                        : "border-[var(--border)] text-[var(--text-muted)]"
                    }`}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>
            </div>
          )}
          {useCustom && currency === "USD" && (
            <div className="mt-2 flex items-center gap-2">
              <span className="text-sm font-semibold">$</span>
              <input
                type="number"
                min={0.5}
                max={500}
                step={0.25}
                value={customUsd}
                onChange={(e) => setCustomUsd(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-sm outline-none"
              />
              <span className="whitespace-nowrap text-xs text-[var(--text-muted)]">
                ≈ ₹{Math.round(Number(customUsd || 0) * USD_TO_INR)}
              </span>
            </div>
          )}
        </div>

        <div className="mt-4">
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
            <Phone className="h-3.5 w-3.5" />
            Mobile Number (Required for Cashfree UPI / OTP)
          </label>
          <input
            type="tel"
            inputMode="numeric"
            maxLength={13}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="10-digit mobile number (e.g. 9876543210)"
            className="w-full rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-xs outline-none focus:border-[var(--border-strong)]"
          />
        </div>

        <div className="mt-4 flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={promoCode}
            onChange={(e) => setPromoCode(e.target.value)}
            placeholder="Promo code (FREEMODEL or TOPUP2X)"
            className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-xs outline-none"
          />
          <button
            type="button"
            disabled={busy || !promoCode.trim()}
            onClick={() => void handlePromo()}
            className="pill-outline rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            Apply
          </button>
        </div>

        {statusMsg && (
          <div
            className={`mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
              statusMsg.type === "ok"
                ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
            }`}
          >
            {statusMsg.type === "ok" && <Check className="h-4 w-4 shrink-0" />}
            <span>{statusMsg.text}</span>
          </div>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleTopup()}
          className="pill-solid mt-5 flex w-full items-center justify-center gap-2 rounded-full py-3 text-xs font-semibold uppercase tracking-wider disabled:opacity-50"
        >
          <Lock className="h-3.5 w-3.5" />
          {busy ? "Opening Cashfree Checkout..." : `Pay ₹${payableInr} via Cashfree`}
        </button>

        <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>256-bit TLS • Server-verified HMAC & Order Settlement</span>
        </div>
      </div>
    </div>
  );
}
