"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Coins, LogOut, Moon, Plus, Sun } from "lucide-react";
import { useApp } from "./AppProvider";
import { formatMoneyFromMicros } from "@/lib/config";

export function Navbar() {
  const pathname = usePathname();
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
    { href: "/", label: "Home" },
    { href: "/playground", label: "Playground" },
    { href: "/models", label: "Models" },
    { href: "/wallet", label: "Pricing & Top-Up" },
    { href: "/dashboard", label: "API Docs" },
    ...(user?.role === "admin" ? [{ href: "/admin", label: "Admin" }] : []),
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-base font-bold tracking-tight">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-gradient-to-tr from-fuchsia-500 via-rose-500 to-amber-400" />
          <span>OmniModel</span>
        </Link>

        <nav className="hidden md:flex items-center gap-6">
          {navItems.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`text-xs font-medium tracking-wide transition-colors ${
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

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCurrency(currency === "USD" ? "INR" : "USD")}
            className="rounded-full border border-[var(--border)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
          >
            {currency === "USD" ? "USD $" : "INR ₹"}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-1 text-[11px] font-semibold text-[var(--text)] hover:border-[var(--border-strong)] transition-colors"
            aria-label="Toggle light and dark mode"
            title={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
          >
            {theme === "light" ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-500" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-fuchsia-400" />
                <span>Dark</span>
              </>
            )}
          </button>

          {user ? (
            <>
              <button
                type="button"
                onClick={() => setTopupOpen(true)}
                className="flex items-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20"
              >
                <Coins className="h-3.5 w-3.5" />
                <span>{formatMoneyFromMicros(user.wallet_balance_micros, currency)}</span>
                <Plus className="h-3 w-3 opacity-80" />
              </button>

              <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1 text-xs">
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
              className="pill-outline inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider"
            >
              Try It For Free
              <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Mobile Nav */}
      <div className="flex md:hidden items-center gap-3 overflow-x-auto border-t border-[var(--border)] px-4 py-2">
        {navItems.map((item) => {
          const active =
            item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap text-xs font-medium ${
                active ? "text-[var(--text)] font-semibold" : "text-[var(--text-muted)]"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </header>
  );
}
