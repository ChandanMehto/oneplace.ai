"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Check,
  Coins,
  Gift,
  Lock,
  Phone,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import {
  FREE_DAILY_TOKENS,
  FREE_MONTHLY_TOKENS,
  MICROS_PER_USD,
  RECHARGE_PACKS,
  USD_TO_INR,
  formatMoneyFromMicros,
  formatNumber,
} from "@/lib/config";
import { runCashfreeCheckout } from "@/lib/cashfree-client";

interface TxItem {
  id: string;
  type: string;
  amount_micros: number;
  currency: string;
  payment_method: string;
  pack_name: string;
  status: string;
  reference: string;
  created_at: string;
}

interface OrderItem {
  order_id: string;
  pack_name: string;
  pay_amount_inr: number;
  credit_micros: number;
  status: string;
  credited: number;
  created_at: string;
}

function WalletContent() {
  const searchParams = useSearchParams();
  const returnOrderId = searchParams.get("order_id");

  const { user, currency, refreshUser, setAuthOpen } = useApp();
  const [transactions, setTransactions] = useState<TxItem[]>([]);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [selectedPack, setSelectedPack] = useState("micro-1");
  const [useCustom, setUseCustom] = useState(false);
  const [customUsd, setCustomUsd] = useState("1.50");
  const [customInr, setCustomInr] = useState("99");
  const [phone, setPhone] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [verifyingOrder, setVerifyingOrder] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadWallet = useCallback(async () => {
    if (!user) return;
    const res = await fetch("/api/wallet");
    if (res.ok) {
      const data = (await res.json()) as { transactions: TxItem[]; orders?: OrderItem[] };
      setTransactions(data.transactions || []);
      setOrders(data.orders || []);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetch("/api/wallet")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { transactions?: TxItem[]; orders?: OrderItem[] } | null) => {
        if (!cancelled && data) {
          setTransactions(data.transactions || []);
          setOrders(data.orders || []);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  const verifyOrder = useCallback(
    async (orderId: string) => {
      setVerifyingOrder(orderId);
      try {
        const res = await fetch("/api/payments/cashfree/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ order_id: orderId }),
        });
        const data = (await res.json()) as { status?: string; error?: string };
        if (data.status === "PAID") {
          setMsg({ ok: true, text: `Order ${orderId} verified & credited to your wallet!` });
        } else {
          setMsg({
            ok: false,
            text: data.error || `Order ${orderId} status: ${data.status || "PENDING"}`,
          });
        }
        await Promise.all([refreshUser(), loadWallet()]);
      } finally {
        setVerifyingOrder(null);
      }
    },
    [refreshUser, loadWallet]
  );

  // Auto-verify if returning from a Cashfree redirect URL with ?order_id=...
  useEffect(() => {
    if (!user || !returnOrderId) return;
    let cancelled = false;
    fetch("/api/payments/cashfree/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_id: returnOrderId }),
    })
      .then(async (res) => {
        const data = (await res.json()) as { status?: string; error?: string };
        if (cancelled) return;
        if (data.status === "PAID") {
          setMsg({ ok: true, text: `Order ${returnOrderId} verified & credited to your wallet!` });
        } else {
          setMsg({
            ok: false,
            text: data.error || `Order ${returnOrderId} status: ${data.status || "PENDING"}`,
          });
        }
        await Promise.all([refreshUser(), loadWallet()]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, returnOrderId, refreshUser, loadWallet]);

  async function doTopup() {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await runCashfreeCheckout({
        packId: useCustom ? undefined : selectedPack,
        customAmountUsd: useCustom && currency === "USD" ? Number(customUsd) : undefined,
        customAmountInr: useCustom && currency === "INR" ? Number(customInr) : undefined,
        customerPhone: phone,
      });
      setMsg({ ok: res.paid, text: res.message });
      await Promise.all([refreshUser(), loadWallet()]);
    } catch (err) {
      setMsg({
        ok: false,
        text: err instanceof Error ? err.message : "Cashfree checkout failed.",
      });
      await loadWallet();
    } finally {
      setBusy(false);
    }
  }

  async function redeemPromo(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      setAuthOpen(true);
      return;
    }
    if (!promoCode.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/wallet/promo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: promoCode.trim() }),
      });
      const data = (await res.json()) as { error?: string; bonus_micros?: number };
      if (!res.ok) {
        setMsg({ ok: false, text: data.error || "Invalid promo code." });
        return;
      }
      setPromoCode("");
      setMsg({
        ok: true,
        text: `Promo applied! Added ${formatMoneyFromMicros(data.bonus_micros || 0, currency)} to your wallet.`,
      });
      await Promise.all([refreshUser(), loadWallet()]);
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <Wallet className="mx-auto h-10 w-10 text-fuchsia-500" />
        <h1 className="mt-4 text-2xl font-bold">Wallet, Cashfree Top-Ups & Free Quota</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Sign in or try the 1-Click Demo account to inspect your free monthly allowance and recharge via Cashfree.
        </p>
        <button
          type="button"
          onClick={() => setAuthOpen(true)}
          className="pill-solid mt-6 rounded-full px-6 py-2.5 text-xs font-semibold uppercase tracking-wider"
        >
          Sign In / Try Demo
        </button>
      </div>
    );
  }

  const monthPct = Math.min(100, Math.round((user.free_tokens_used_month / FREE_MONTHLY_TOKENS) * 100));
  const dayPct = Math.min(100, Math.round((user.free_tokens_used_today / FREE_DAILY_TOKENS) * 100));
  const selectedPackObj = RECHARGE_PACKS.find((p) => p.id === selectedPack);
  const payableInr = useCustom
    ? currency === "INR"
      ? Math.max(1, Math.round(Number(customInr || 0) * 100) / 100)
      : Math.max(1, Math.round(Number(customUsd || 0) * USD_TO_INR * 100) / 100)
    : Math.max(1, Math.round((selectedPackObj?.priceUsd || 0.99) * USD_TO_INR * 100) / 100);

  return (
    <div className="relative flex-1">
      <div className="hero-aurora animate-aurora pointer-events-none absolute inset-x-0 top-0 mx-auto h-52 max-w-4xl opacity-40" />
      <div className="relative mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="font-editorial italic text-lg text-[var(--text-muted)]">
              Prepaid Wallet
            </span>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Wallet & Micro-Recharge</h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Prepaid pay-as-you-go balance powered by Cashfree Payments (UPI, Cards, Netbanking) with zero auto-renewal.
            </p>
          </div>
        </div>

        {/* Balances Row */}
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <div className="surface-card rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Prepaid Wallet Balance</span>
              <Coins className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-2 text-3xl font-bold text-emerald-700 dark:text-emerald-400">
              {formatMoneyFromMicros(user.wallet_balance_micros, currency)}
            </div>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Never expires. Used for Paid Frontier models & overflow after free tokens.
            </p>
          </div>

          <div className="surface-card rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Monthly Free Token Pool</span>
              <span>{monthPct}% used</span>
            </div>
            <div className="mt-2 text-2xl font-bold">
              {formatNumber(Math.max(0, FREE_MONTHLY_TOKENS - user.free_tokens_used_month))}
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
              <div
                className="h-full bg-gradient-to-r from-fuchsia-500 to-orange-400"
                style={{ width: `${monthPct}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
              Resets {new Date(user.free_tokens_reset_at).toLocaleDateString()}
            </p>
          </div>

          <div className="surface-card rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Daily Free Cap</span>
              <span>{dayPct}% used</span>
            </div>
            <div className="mt-2 text-2xl font-bold">
              {formatNumber(Math.max(0, FREE_DAILY_TOKENS - user.free_tokens_used_today))}
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
              <div className="h-full bg-emerald-500" style={{ width: `${dayPct}%` }} />
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
              250,000 free tokens/day across Free models
            </p>
          </div>
        </div>

        {/* Recharge & Promo Grid */}
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <div className="surface-card rounded-3xl p-4 sm:p-6 lg:col-span-7">
            <h2 className="text-lg font-bold tracking-tight">Choose a Recharge Pack or Custom Amount</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {RECHARGE_PACKS.map((pack) => {
                const active = !useCustom && selectedPack === pack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => {
                      setUseCustom(false);
                      setSelectedPack(pack.id);
                    }}
                    className={`rounded-2xl border p-4 text-left transition-all ${
                      active
                        ? "border-fuchsia-500 bg-fuchsia-500/10"
                        : "border-[var(--border)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{pack.name}</span>
                      {pack.bonusPct > 0 && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                          +{pack.bonusPct}% Bonus
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-2xl font-bold">
                      {formatMoneyFromMicros(Math.round(pack.priceUsd * MICROS_PER_USD), currency)}
                    </div>
                    <div className="mt-1 text-xs text-[var(--text-muted)]">
                      Credits {formatMoneyFromMicros(Math.round(pack.creditUsd * MICROS_PER_USD), currency)}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 rounded-2xl border border-[var(--border)] p-4">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={useCustom}
                  onChange={(e) => setUseCustom(e.target.checked)}
                  className="accent-fuchsia-500"
                />
                {currency === "INR"
                  ? "Custom Rupees Recharge (min ₹49)"
                  : `Custom Micro Recharge (from $0.50 / ₹${Math.round(0.5 * USD_TO_INR)})`}
              </label>
              {useCustom && currency === "INR" && (
                <div className="mt-3 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <span className="font-semibold">₹</span>
                    <input
                      type="number"
                      min={49}
                      max={50000}
                      step={1}
                      value={customInr}
                      onChange={(e) => setCustomInr(e.target.value)}
                      className="w-32 sm:w-40 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-sm outline-none"
                    />
                    <span className="text-xs text-[var(--text-muted)]">
                      ≈ ${(Number(customInr || 0) / USD_TO_INR).toFixed(2)} USD wallet credit
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[49, 99, 199, 499].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCustomInr(String(amt))}
                        className={`rounded-full border px-3 py-1 text-xs font-medium ${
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
                <div className="mt-3 flex flex-wrap items-center gap-2 sm:gap-3">
                  <span className="font-semibold">$</span>
                  <input
                    type="number"
                    min={0.5}
                    max={500}
                    step={0.25}
                    value={customUsd}
                    onChange={(e) => setCustomUsd(e.target.value)}
                    className="w-32 sm:w-40 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-sm outline-none"
                  />
                  <span className="text-xs text-[var(--text-muted)]">
                    ≈ ₹{Math.round(Number(customUsd || 0) * USD_TO_INR)} INR
                  </span>
                </div>
              )}
            </div>

            <div className="mt-4">
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
                <Phone className="h-3.5 w-3.5" />
                Mobile Number (Required by Cashfree UPI / Cards / Netbanking)
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={13}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number (e.g. 9876543210)"
                className="w-full rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-sm outline-none focus:border-[var(--border-strong)]"
              />
            </div>

            {msg && (
              <div
                className={`mt-4 flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${
                  msg.ok
                    ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                }`}
              >
                {msg.ok && <Check className="h-4 w-4 shrink-0" />}
                <span>{msg.text}</span>
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void doTopup()}
              className="pill-solid mt-5 flex w-full items-center justify-center gap-2 rounded-full py-3 text-xs font-semibold uppercase tracking-wider disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" />
              {busy ? "Opening Cashfree Checkout..." : `Pay ₹${payableInr} via Cashfree`}
            </button>

            <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Official Cashfree Production Gateway • Atomic Idempotent Wallet Settlement</span>
            </div>
          </div>

          {/* Promo, Cashfree Orders & Ledger */}
          <div className="space-y-4 lg:col-span-5">
            <div className="surface-card rounded-3xl p-6">
              <div className="flex items-center gap-2 font-semibold">
                <Gift className="h-4 w-4 text-amber-500" />
                Redeem Promo / Recharge Voucher
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Test codes: <code className="font-semibold text-emerald-700 dark:text-emerald-400">FREEMODEL</code> (+$1.00) or{" "}
                <code className="font-semibold text-emerald-700 dark:text-emerald-400">TOPUP2X</code> (+$2.00)
              </p>
              <form onSubmit={(e) => void redeemPromo(e)} className="mt-3 flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="Enter voucher code"
                  className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 py-2 text-xs uppercase outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="pill-solid rounded-full px-4 py-2 text-xs font-semibold"
                >
                  Redeem
                </button>
              </form>
            </div>

            {orders.length > 0 && (
              <div className="surface-card rounded-3xl p-6">
                <div className="flex items-center gap-2 font-semibold">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Cashfree Payment Orders
                </div>
                <div className="mt-3 max-h-52 space-y-2 overflow-y-auto pr-1">
                {orders.map((ord) => (
                  <div
                    key={ord.order_id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{ord.pack_name}</div>
                      <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                        ₹{ord.pay_amount_inr} • {ord.order_id}
                      </div>
                    </div>
                    {ord.status === "PAID" ? (
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        PAID
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={verifyingOrder === ord.order_id}
                        onClick={() => void verifyOrder(ord.order_id)}
                        className="pill-outline inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-semibold"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${verifyingOrder === ord.order_id ? "animate-spin" : ""}`}
                        />
                        Verify
                      </button>
                    )}
                  </div>
                ))}
              </div>
              </div>
            )}

            <div className="surface-card rounded-3xl p-6">
              <div className="flex items-center gap-2 font-semibold">
                <Receipt className="h-4 w-4 text-fuchsia-500" />
                Recent Recharges & Credits
              </div>
              <div className="mt-3 max-h-60 space-y-2 overflow-y-auto pr-1">
                {transactions.length === 0 && (
                  <div className="text-xs text-[var(--text-muted)]">No transactions yet.</div>
                )}
                {transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border)] px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{tx.pack_name}</div>
                      <div className="truncate text-[11px] text-[var(--text-muted)]">
                        {tx.payment_method.toUpperCase()} • {tx.reference}
                      </div>
                    </div>
                    <div className="shrink-0 text-right whitespace-nowrap">
                      <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                        +{formatMoneyFromMicros(tx.amount_micros, currency)}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {new Date(tx.created_at).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function WalletPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[var(--text-muted)]">Loading wallet...</div>}>
      <WalletContent />
    </Suspense>
  );
}
