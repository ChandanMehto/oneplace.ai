"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  Code2,
  Coins,
  Home,
  Layers,
  LogOut,
  Menu,
  Moon,
  Plus,
  Shield,
  Sparkles,
  Sun,
  Wallet,
  X,
} from "lucide-react";
import { useApp } from "./AppProvider";
import { formatMoneyFromMicros } from "@/lib/config";

export function Navbar() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const {
    user,
    currency,
    setCurrency,
    theme,
    toggleTheme,
    setAuthOpen,
    setTopupOpen,
    logout,
  } = useApp();

  const navItems = [
    { href: "/", label: "Home", icon: Home },
    { href: "/playground", label: "Playground", icon: Sparkles },
    { href: "/models", label: "Models", icon: Layers },
    { href: "/wallet", label: "Pricing & Top-Up", icon: Wallet },
    { href: "/dashboard", label: "API Docs", icon: Code2 },
    ...(user?.role === "admin" ? [{ href: "/admin", label: "Admin", icon: Shield }] : []),
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-14 sm:h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <Link
          href="/"
          onClick={() => setMobileMenuOpen(false)}
          className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[15px] sm:text-base font-bold tracking-tight"
        >
          <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-gradient-to-tr from-fuchsia-500 via-rose-500 to-amber-400" />
          <span>OnePlace</span>
        </Link>

        <nav className="hidden md:flex items-center gap-4 lg:gap-6">
          {navItems.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap text-xs font-medium tracking-wide transition-colors ${
                  active
                    ? "text-[var(--text)] font-semibold"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setCurrency(currency === "USD" ? "INR" : "USD")}
            aria-label="Toggle currency"
            className="inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-[var(--border)] px-2.5 text-[11px] font-semibold text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
          >
            <span className="sm:hidden">{currency === "USD" ? "$" : "₹"}</span>
            <span className="hidden sm:inline">{currency === "USD" ? "USD $" : "INR ₹"}</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 sm:px-3 text-[11px] font-semibold text-[var(--text)] hover:border-[var(--border-strong)] transition-colors"
            aria-label="Toggle light and dark mode"
            title={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
          >
            {theme === "light" ? (
              <>
                <Sun className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                <span className="hidden md:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 shrink-0 text-fuchsia-400" />
                <span className="hidden md:inline">Dark</span>
              </>
            )}
          </button>

          {user ? (
            <>
              <button
                type="button"
                onClick={() => setTopupOpen(true)}
                className="inline-flex h-8 shrink-0 items-center gap-1 sm:gap-1.5 whitespace-nowrap rounded-full border border-emerald-600/30 bg-emerald-500/10 px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20"
              >
                <Coins className="h-3.5 w-3.5 shrink-0" />
                <span>{formatMoneyFromMicros(user.wallet_balance_micros, currency)}</span>
                <Plus className="h-3 w-3 shrink-0 opacity-80" />
              </button>

              <div className="hidden md:flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border)] px-3 py-1 text-xs">
                <span className="max-w-[96px] truncate font-medium">{user.name}</span>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="text-[var(--text-muted)] hover:text-rose-500"
                  title="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="pill-outline inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 sm:px-4 text-[11px] font-semibold uppercase tracking-wider"
            >
              <span className="sm:hidden">Sign In</span>
              <span className="hidden sm:inline">Try It For Free</span>
              <ArrowRight className="h-3 w-3 shrink-0" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? "Close menu" : "Open navigation menu"}
            aria-expanded={mobileMenuOpen}
            className="inline-flex md:hidden h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--text)] hover:border-[var(--border-strong)]"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Collapsible Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="animate-fade-up md:hidden border-t border-[var(--border)] bg-[var(--bg)]/95 px-4 py-4 backdrop-blur-xl shadow-xl">
          <nav className="grid gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-[var(--pill-bg)] text-[var(--pill-text)] font-semibold"
                      : "text-[var(--text)] hover:bg-[var(--bg-subtle)]"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0 opacity-80" />
                    <span>{item.label}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 opacity-60" />
                </Link>
              );
            })}
          </nav>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3.5">
            {user ? (
              <>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">{user.name}</div>
                  <div className="truncate text-[11px] text-[var(--text-muted)]">{user.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCurrency(currency === "USD" ? "INR" : "USD")}
                    className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
                  >
                    {currency === "USD" ? "USD $" : "INR ₹"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void logout();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              </>
            ) : (
              <div className="flex w-full items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthOpen(true);
                  }}
                  className="pill-solid flex flex-1 items-center justify-center gap-2 rounded-full py-2.5 text-xs font-semibold uppercase tracking-wider"
                >
                  Sign In / 1-Click Demo
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrency(currency === "USD" ? "INR" : "USD")}
                  className="shrink-0 rounded-full border border-[var(--border)] px-3.5 py-2.5 text-xs font-semibold"
                >
                  {currency === "USD" ? "USD $" : "INR ₹"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
