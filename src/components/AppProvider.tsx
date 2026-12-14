"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Currency } from "@/lib/config";

export interface ClientUser {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin";
  wallet_balance_micros: number;
  free_tokens_used_month: number;
  free_tokens_reset_at: string;
  free_tokens_used_today: number;
  free_tokens_day: string;
  has_openrouter_key?: boolean;
  created_at: string;
}

interface Limits {
  free_monthly_tokens: number;
  free_daily_tokens: number;
}

interface AppContextValue {
  user: ClientUser | null;
  loadingUser: boolean;
  limits: Limits;
  currency: Currency;
  setCurrency: (c: Currency) => void;
  theme: "dark" | "light";
  toggleTheme: () => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  authOpen: boolean;
  setAuthOpen: (open: boolean) => void;
  topupOpen: boolean;
  setTopupOpen: (open: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<ClientUser | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [limits, setLimits] = useState<Limits>({
    free_monthly_tokens: 1_000_000,
    free_daily_tokens: 250_000,
  });
  const [currency, setCurrencyState] = useState<Currency>("INR");
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const [authOpen, setAuthOpen] = useState(false);
  const [topupOpen, setTopupOpen] = useState(false);

  const setCurrency = useCallback((c: Currency) => {
    setCurrencyState(c);
    try {
      localStorage.setItem("om-currency", c);
    } catch {
      // ignore
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { user: ClientUser | null; limits?: Limits };
        setUser(data.user);
        if (data.limits) setLimits(data.limits);
      }
    } finally {
      setLoadingUser(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("om-theme");
      if (saved === "dark" || saved === "light") {
        document.documentElement.classList.toggle("dark", saved === "dark");
        queueMicrotask(() => setTheme(saved));
      } else {
        document.documentElement.classList.remove("dark");
      }
      const savedCurr = localStorage.getItem("om-currency");
      if (savedCurr === "USD" || savedCurr === "INR") {
        queueMicrotask(() => setCurrencyState(savedCurr));
      }
    } catch {
      // ignore
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      try {
        localStorage.setItem("om-theme", next);
      } catch {
        // ignore
      }
      if (typeof document !== "undefined") {
        document.documentElement.classList.toggle("dark", next === "dark");
      }
      return next;
    });
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        loadingUser,
        limits,
        currency,
        setCurrency,
        theme,
        toggleTheme,
        refreshUser,
        logout,
        authOpen,
        setAuthOpen,
        topupOpen,
        setTopupOpen,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
