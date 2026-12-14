"use client";

import { useState } from "react";
import { Sparkles, X } from "lucide-react";
import { useApp } from "./AppProvider";

export function AuthModal() {
  const { authOpen, setAuthOpen, refreshUser } = useApp();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!authOpen) return null;

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, name }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Authentication failed.");
        return;
      }
      await refreshUser();
      setAuthOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function demoSignIn(role: "user" | "admin") {
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (res.ok) {
        await refreshUser();
        setAuthOpen(false);
      } else {
        setError("Failed to start demo session.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4 backdrop-blur-md">
      <div className="surface-card animate-scale-in relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl p-5 sm:p-6 shadow-2xl">
        <button
          type="button"
          onClick={() => setAuthOpen(false)}
          className="absolute right-4 top-4 rounded-full p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 className="text-xl font-bold tracking-tight">
          {mode === "login" ? "Sign in to OnePlace" : "Create your free account"}
        </h2>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Start with 1,000,000 free monthly tokens. Top up from $0.99 anytime.
        </p>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void demoSignIn("user")}
            className="flex items-center justify-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20"
          >
            <Sparkles className="h-3.5 w-3.5" />
            1-Click Demo User
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void demoSignIn("admin")}
            className="flex items-center justify-center gap-1.5 rounded-full border border-fuchsia-600/30 bg-fuchsia-500/10 px-3 py-2 text-xs font-semibold text-fuchsia-700 dark:text-fuchsia-300 hover:bg-fuchsia-500/20"
          >
            1-Click Admin
          </button>
        </div>

        <div className="my-4 flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
          <div className="h-px flex-1 bg-[var(--border)]" />
          or continue with email
          <div className="h-px flex-1 bg-[var(--border)]" />
        </div>

        <form onSubmit={(e) => void submitForm(e)} className="space-y-3">
          {mode === "register" && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm outline-none focus:border-[var(--border-strong)]"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="pill-solid w-full rounded-full py-2.5 text-xs font-semibold uppercase tracking-wider disabled:opacity-50"
          >
            {busy ? "Please wait..." : mode === "login" ? "Sign In" : "Create Free Account"}
          </button>
        </form>

        <div className="mt-4 text-center text-xs text-[var(--text-muted)]">
          {mode === "login" ? (
            <>
              New here?{" "}
              <button
                type="button"
                onClick={() => setMode("register")}
                className="font-semibold text-[var(--text)] hover:underline"
              >
                Create free account
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => setMode("login")}
                className="font-semibold text-[var(--text)] hover:underline"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
