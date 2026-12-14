"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Check,
  Columns2,
  Coins,
  Copy,
  KeyRound,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { AiVendorLogo } from "@/components/AiVendorLogo";
import { ChatMessageContent } from "@/components/ChatMessageContent";
import { ModelPicker, type PickerModel } from "@/components/ModelPicker";
import { FREE_MONTHLY_TOKENS, formatMoneyFromMicros, formatNumber, formatPer1MTokens } from "@/lib/config";
import { fetchPuterModels, resolvePuterModelId, streamPuterCompletion } from "@/lib/puter-client";

interface ConversationItem {
  id: string;
  title: string;
  model_id: string;
  system_prompt: string;
  updated_at: string;
}

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  reasoning?: string;
  model_id?: string;
  prompt_tokens?: number;
  completion_tokens?: number;
  cost_micros?: number;
  billed_mode?: string;
}

const QUICK_ORBIT_IDS = [
  "openrouter/free",
  "google/gemma-4-31b-it:free",
  "anthropic/claude-sonnet-5.5",
  "openai/gpt-6.2-sol",
  "google/gemini-4-hydrogen",
  "deepseek/deepseek-v4.1-flash-1017",
];

function PlaygroundContent() {
  const searchParams = useSearchParams();
  const initialModel = searchParams.get("model") || "openrouter/free";

  const { user, currency, refreshUser, setAuthOpen, setTopupOpen } = useApp();
  const [engine, setEngine] = useState<"openrouter" | "puter">("openrouter");
  const [models, setModels] = useState<PickerModel[]>([]);
  const [puterModels, setPuterModels] = useState<PickerModel[]>([]);
  const [loadingPuter, setLoadingPuter] = useState(false);
  const [selectedModel, setSelectedModel] = useState(initialModel);
  const [compareMode, setCompareMode] = useState(false);
  const [compareModel, setCompareModel] = useState("anthropic/claude-sonnet-5.5");
  const [compareOutput, setCompareOutput] = useState<{
    text: string;
    reasoning: string;
    usage?: string;
    error?: string;
  } | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [systemPrompt, setSystemPrompt] = useState("You are a helpful, concise AI assistant.");
  const [temperature, setTemperature] = useState(0.7);
  const [showSettings, setShowSettings] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [orKeyInput, setOrKeyInput] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadConversations = useCallback(async () => {
    if (!user) return;
    const res = await fetch("/api/conversations");
    if (res.ok) {
      const data = (await res.json()) as { conversations: ConversationItem[] };
      setConversations(data.conversations);
    }
  }, [user]);

  const refreshModels = useCallback(async () => {
    const r = await fetch("/api/models", { cache: "no-store" });
    if (r.ok) {
      const d = (await r.json()) as { models?: PickerModel[] };
      setModels(d.models || []);
    }
  }, []);

  useEffect(() => {
    fetch("/api/models")
      .then((r) => r.json())
      .then((d: { models?: PickerModel[] }) => {
        const list = d.models || [];
        setModels(list);
      })
      .catch(() => {});
  }, []);

  async function switchEngine(next: "openrouter" | "puter") {
    setEngine(next);
    setQuotaError(null);
    if (next === "puter") {
      if (puterModels.length === 0) {
        setLoadingPuter(true);
        try {
          const list = await fetchPuterModels();
          setPuterModels(list);
          if (list.length > 0) {
            setSelectedModel((prev) => resolvePuterModelId(prev, list));
          }
        } catch (err) {
          setQuotaError(
            err instanceof Error
              ? err.message
              : "Could not load Puter.js SDK from https://js.puter.com/v2/."
          );
        } finally {
          setLoadingPuter(false);
        }
      } else {
        setSelectedModel((prev) => resolvePuterModelId(prev, puterModels));
      }
    } else if (models.length > 0 && !models.some((m) => m.id === selectedModel)) {
      setSelectedModel("openrouter/free");
    }
  }

  async function saveOpenRouterKey(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setKeyBusy(true);
    setKeyFeedback(null);
    try {
      const res = await fetch("/api/playground/key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: orKeyInput.trim(), save_platform_wide: true }),
      });
      const data = (await res.json()) as { error?: string; details?: string };
      if (!res.ok) {
        setKeyFeedback({ ok: false, text: data.error || "Invalid OpenRouter key." });
        return;
      }
      setOrKeyInput("");
      setKeyFeedback({ ok: true, text: `${data.details || "OpenRouter connected!"} All 400+ models are now live.` });
      setQuotaError(null);
      await Promise.all([refreshUser(), refreshModels()]);
    } finally {
      setKeyBusy(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetch("/api/conversations")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { conversations?: ConversationItem[] } | null) => {
        if (!cancelled && data) setConversations(data.conversations || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, compareOutput]);

  async function openConversation(id: string) {
    const res = await fetch(`/api/conversations/${id}`);
    if (res.ok) {
      const data = (await res.json()) as {
        conversation: ConversationItem;
        messages: ChatMsg[];
      };
      setActiveConvId(id);
      setSelectedModel(data.conversation.model_id);
      setSystemPrompt(data.conversation.system_prompt || "");
      setMessages(data.messages);
      setQuotaError(null);
      setCompareOutput(null);
      setMobileDrawerOpen(false);
    }
  }

  async function deleteConversation(id: string) {
    await fetch(`/api/conversations/${id}`, { method: "DELETE" });
    if (activeConvId === id) {
      setActiveConvId(null);
      setMessages([]);
    }
    void loadConversations();
  }

  function startNewChat() {
    setActiveConvId(null);
    setMessages([]);
    setCompareOutput(null);
    setQuotaError(null);
    setMobileDrawerOpen(false);
  }

  function stopStreaming() {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  }

  function copyMessage(id: string, text: string) {
    void navigator.clipboard.writeText(text);
    setCopiedMsgId(id);
    setTimeout(() => setCopiedMsgId(null), 1400);
  }

  async function streamSingle(
    modelId: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
    saveHistory: boolean,
    onChunk: (evt: {
      type: string;
      delta?: string;
      conversation_id?: string;
      usage?: {
        prompt_tokens: number;
        completion_tokens: number;
        cost_micros: number;
        billed_mode: string;
      };
    }) => void
  ): Promise<{ ok: boolean; status: number; errorMsg?: string }> {
    const res = await fetch("/api/playground/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: abortRef.current?.signal,
      body: JSON.stringify({
        conversation_id: saveHistory ? activeConvId || undefined : undefined,
        model_id: modelId,
        messages: history,
        system_prompt: systemPrompt,
        temperature,
        save_history: saveHistory,
      }),
    });

    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as {
        needs_api_key?: boolean;
        error?: string | { message?: string };
      };
      if (data.needs_api_key || res.status === 424) {
        setShowKeyBox(true);
      }
      const msg =
        typeof data.error === "string"
          ? data.error
          : data.error?.message || `HTTP ${res.status} error`;
      return { ok: false, status: res.status, errorMsg: msg };
    }

    const reader = res.body?.getReader();
    if (!reader) return { ok: false, status: 500, errorMsg: "No response stream" };

    const decoder = new TextDecoder();
    let buf = "";
    let streamError: string | null = null;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const parsed = JSON.parse(payload) as { type?: string; error?: string };
          if (parsed.type === "error" && parsed.error) {
            streamError = parsed.error;
          } else {
            onChunk(parsed as never);
          }
        } catch {
          // ignore
        }
      }
    }
    if (streamError) {
      return { ok: false, status: 502, errorMsg: streamError };
    }
    return { ok: true, status: 200 };
  }

  async function regenerateLast() {
    if (streaming || messages.length === 0) return;
    const lastUserIdx = [...messages].map((m) => m.role).lastIndexOf("user");
    if (lastUserIdx === -1) return;
    const prompt = messages[lastUserIdx].content;
    const prior = messages.slice(0, lastUserIdx);
    setMessages(prior);
    await sendPromptDirect(prompt, prior);
  }

  async function sendMessage(e?: React.FormEvent) {
    e?.preventDefault();
    if (!input.trim() || streaming) return;
    const prompt = input.trim();
    setInput("");
    await sendPromptDirect(prompt, messages);
  }

  async function sendPromptDirect(prompt: string, baseMessages: ChatMsg[]) {
    if (!user) {
      setAuthOpen(true);
      return;
    }

    setQuotaError(null);
    setStreaming(true);
    abortRef.current = new AbortController();

    const userMsg: ChatMsg = {
      id: `local_u_${Date.now()}`,
      role: "user",
      content: prompt,
    };
    const assistantId = `local_a_${Date.now()}`;
    const nextHistory = [...baseMessages, userMsg].map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages([
      ...baseMessages,
      userMsg,
      { id: assistantId, role: "assistant", content: "", reasoning: "", model_id: selectedModel },
    ]);

    if (compareMode) {
      setCompareOutput({ text: "", reasoning: "" });
    }

    try {
      if (engine === "puter") {
        const puterList = puterModels.length > 0 ? puterModels : await fetchPuterModels();
        if (puterModels.length === 0) setPuterModels(puterList);
        const targetPuterId = resolvePuterModelId(selectedModel, puterList);
        const startTime = Date.now();

        const puterMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
          ...(systemPrompt.trim() ? [{ role: "system" as const, content: systemPrompt.trim() }] : []),
          ...nextHistory,
        ];

        const { text: puterText, reasoning: puterReasoning } = await streamPuterCompletion({
          messages: puterMessages,
          modelId: targetPuterId,
          temperature,
          signal: abortRef.current.signal,
          onReasoning: (delta) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, reasoning: (m.reasoning || "") + delta } : m
              )
            );
          },
          onText: (delta) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + delta } : m))
            );
          },
        });

        if (!abortRef.current?.signal.aborted && (puterText || puterReasoning)) {
          const saveRes = await fetch("/api/playground/puter-save", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              conversation_id: activeConvId || undefined,
              model_id: targetPuterId,
              system_prompt: systemPrompt,
              user_message: prompt,
              assistant_message: puterText,
              reasoning: puterReasoning,
              latency_ms: Date.now() - startTime,
            }),
          });
          if (saveRes.ok) {
            const saved = (await saveRes.json()) as {
              conversation_id?: string;
              prompt_tokens?: number;
              completion_tokens?: number;
            };
            if (saved.conversation_id) setActiveConvId(saved.conversation_id);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      model_id: targetPuterId,
                      prompt_tokens: saved.prompt_tokens,
                      completion_tokens: saved.completion_tokens,
                      cost_micros: 0,
                      billed_mode: "free_quota",
                    }
                  : m
              )
            );
          }
        }
        await Promise.all([refreshUser(), loadConversations()]);
        return;
      }

      const primaryPromise = streamSingle(selectedModel, nextHistory, true, (evt) => {
        if (evt.type === "meta" && evt.conversation_id) {
          setActiveConvId(evt.conversation_id);
        } else if (evt.type === "reasoning" && evt.delta) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, reasoning: (m.reasoning || "") + evt.delta } : m
            )
          );
        } else if (evt.type === "text" && evt.delta) {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + evt.delta } : m))
          );
        } else if (evt.type === "done" && evt.usage) {
          if (evt.conversation_id) setActiveConvId(evt.conversation_id);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    prompt_tokens: evt.usage?.prompt_tokens,
                    completion_tokens: evt.usage?.completion_tokens,
                    cost_micros: evt.usage?.cost_micros,
                    billed_mode: evt.usage?.billed_mode,
                  }
                : m
            )
          );
        }
      });

      const comparePromise = compareMode
        ? streamSingle(compareModel, nextHistory, false, (evt) => {
            if (evt.type === "reasoning" && evt.delta) {
              setCompareOutput((prev) => ({
                text: prev?.text || "",
                reasoning: (prev?.reasoning || "") + evt.delta,
              }));
            } else if (evt.type === "text" && evt.delta) {
              setCompareOutput((prev) => ({
                text: (prev?.text || "") + evt.delta,
                reasoning: prev?.reasoning || "",
              }));
            } else if (evt.type === "done" && evt.usage) {
              setCompareOutput((prev) => ({
                text: prev?.text || "",
                reasoning: prev?.reasoning || "",
                usage: `${evt.usage?.prompt_tokens}+${evt.usage?.completion_tokens} tok • ${
                  evt.usage?.billed_mode === "free_quota"
                    ? "Free Quota"
                    : formatMoneyFromMicros(evt.usage?.cost_micros || 0, currency)
                }`,
              }));
            }
          })
        : Promise.resolve(null);

      const [primaryRes, compareRes] = await Promise.all([primaryPromise, comparePromise]);

      if (!primaryRes.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== assistantId && m.id !== userMsg.id));
        setQuotaError(primaryRes.errorMsg || "Failed to get model response.");
      }
      if (compareRes && !compareRes.ok) {
        setCompareOutput({
          text: "",
          reasoning: "",
          error: compareRes.errorMsg || "Compare model blocked (HTTP 402)",
        });
      }

      await Promise.all([refreshUser(), loadConversations()]);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setQuotaError(err instanceof Error ? err.message : "Network error during streaming.");
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  }

  const displayedModels = engine === "puter" && puterModels.length > 0 ? puterModels : models;
  const activeModelObj = displayedModels.find((m) => m.id === selectedModel);
  const compareModelObj = displayedModels.find((m) => m.id === compareModel);
  const orbitModels = QUICK_ORBIT_IDS.map((id) => models.find((m) => m.id === id)).filter(
    Boolean
  ) as PickerModel[];
  const freePct = user
    ? Math.min(100, Math.round((user.free_tokens_used_month / FREE_MONTHLY_TOKENS) * 100))
    : 0;

  const sidebarInner = (
    <>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={startNewChat}
          className="pill-solid flex flex-1 items-center justify-center gap-2 rounded-full py-2.5 text-xs font-semibold uppercase tracking-wider"
        >
          <Plus className="h-4 w-4" />
          New Chat
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="hidden lg:inline-flex rounded-full border border-[var(--border)] p-2 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
          title="Collapse sidebar"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(false)}
          className="inline-flex lg:hidden rounded-full border border-[var(--border)] p-2 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
          aria-label="Close drawer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 flex min-h-0 flex-1 flex-col overflow-y-auto pr-1">
        {user ? (
          <div className="shrink-0 rounded-2xl border border-[var(--border)] bg-[var(--bg-subtle)] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-muted)]">Prepaid Wallet</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                {formatMoneyFromMicros(user.wallet_balance_micros, currency)}
              </span>
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
              <span>Free Monthly Pool</span>
              <span>{freePct}% used</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 via-rose-500 to-orange-400 transition-all duration-500"
                style={{ width: `${freePct}%` }}
              />
            </div>
            <div className="mt-1.5 text-[10px] text-[var(--text-muted)]">
              {formatNumber(Math.max(0, FREE_MONTHLY_TOKENS - user.free_tokens_used_month))} tokens left
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileDrawerOpen(false);
                setTopupOpen(true);
              }}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-500/10 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors"
            >
              <Coins className="h-3.5 w-3.5" />
              Top Up from {currency === "INR" ? "₹85" : "$0.99"}
            </button>
          </div>
        ) : (
          <div className="shrink-0 rounded-2xl border border-fuchsia-500/30 bg-fuchsia-500/10 p-3.5 text-xs">
            <p className="text-[var(--text-muted)]">
              Sign in or click 1-Click Demo to chat with all {models.length || 390}+ free & paid models.
            </p>
            <button
              type="button"
              onClick={() => {
                setMobileDrawerOpen(false);
                setAuthOpen(true);
              }}
              className="pill-solid mt-2.5 w-full rounded-full py-2 text-xs font-semibold uppercase tracking-wider"
            >
              Sign In / Demo
            </button>
          </div>
        )}

        <div className="mt-5 flex flex-col">
          <div className="mb-2 flex shrink-0 items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            <span>Recent Threads</span>
            <span>{conversations.length}</span>
          </div>
          <div className="space-y-1 pr-1">
            {conversations.length === 0 && (
              <div className="rounded-xl border border-dashed border-[var(--border)] p-3 text-center text-xs text-[var(--text-muted)]">
                Your threads appear here.
              </div>
            )}
            {conversations.map((c) => {
              const cModel = models.find((m) => m.id === c.model_id);
              return (
                <div
                  key={c.id}
                  className={`group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition-colors ${
                    activeConvId === c.id
                      ? "bg-[var(--pill-bg)] text-[var(--pill-text)]"
                      : "hover:bg-[var(--bg-subtle)] text-[var(--text-muted)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void openConversation(c.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left font-medium"
                  >
                    <AiVendorLogo
                      vendor={cModel?.vendor || ""}
                      modelId={c.model_id}
                      size="sm"
                    />
                    <span className="truncate">{c.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteConversation(c.id)}
                    className="shrink-0 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 hover:text-rose-500"
                    title="Delete chat"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div className="relative flex flex-1 flex-col">
      {/* Ambient Futuristic Aurora */}
      <div className="hero-aurora animate-aurora pointer-events-none absolute inset-x-0 top-0 mx-auto h-64 max-w-5xl opacity-35" />

      {/* Mobile Slide-Over Drawer for Threads & Wallet */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="animate-scale-in relative z-10 flex h-full w-[min(86vw,320px)] flex-col border-r border-[var(--border)] bg-[var(--bg)] p-4 shadow-2xl">
            {sidebarInner}
          </aside>
        </div>
      )}

      <div className="relative mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-3 px-2 py-2 sm:gap-4 sm:px-6 sm:py-4 lg:flex-row lg:items-start">
        {/* Static/Sticky Left Rail on Desktop */}
        {sidebarOpen && (
          <aside className="surface-card animate-fade-up hidden lg:flex lg:sticky lg:top-[5rem] lg:z-20 lg:h-[calc(100dvh-6rem)] lg:w-72 lg:shrink-0 lg:flex-col lg:overflow-hidden rounded-3xl p-4 shadow-sm">
            {sidebarInner}
          </aside>
        )}

        {/* Futuristic Chat Studio Canvas */}
        <div className="surface-card flex min-h-[calc(100dvh-7.25rem)] flex-1 flex-col overflow-hidden rounded-2xl shadow-xl sm:min-h-[75dvh] sm:rounded-[28px] lg:h-[calc(100dvh-6rem)] lg:min-h-0">
          {/* Top Glass Command Bar (z-30 keeps ModelPicker dropdown cleanly above chat canvas) */}
          <div className="relative z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg)]/85 px-2.5 py-2.5 backdrop-blur-md sm:px-4 sm:py-3">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="inline-flex lg:hidden items-center justify-center rounded-full border border-[var(--border)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                title="Open chats & wallet"
                aria-label="Open chats & wallet"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>

              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  className="hidden lg:inline-flex rounded-full border border-[var(--border)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                  title="Expand sidebar"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </button>
              )}

              <ModelPicker
                models={displayedModels}
                value={selectedModel}
                onChange={(id) => setSelectedModel(id)}
              />

              <button
                type="button"
                onClick={startNewChat}
                className="inline-flex lg:hidden items-center justify-center rounded-full border border-[var(--border)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                title="New Chat"
                aria-label="New Chat"
              >
                <Plus className="h-4 w-4" />
              </button>

              {compareMode && engine === "openrouter" && (
                <>
                  <span className="font-editorial italic text-xs sm:text-sm text-[var(--text-muted)]">vs</span>
                  <ModelPicker
                    models={displayedModels}
                    value={compareModel}
                    onChange={(id) => setCompareModel(id)}
                    compact
                  />
                </>
              )}
            </div>

            <div className="flex w-full items-center justify-between gap-1.5 sm:w-auto sm:justify-end sm:gap-2">
              {/* Engine Switcher: OpenRouter Server Gateway vs Puter.js Free Browser AI */}
              <div className="flex shrink-0 rounded-full border border-[var(--border)] bg-[var(--bg)] p-0.5 text-[10px] sm:text-[11px]">
                <button
                  type="button"
                  onClick={() => void switchEngine("openrouter")}
                  className={`whitespace-nowrap rounded-full px-2 py-1 sm:px-2.5 font-semibold transition-colors ${
                    engine === "openrouter"
                      ? "bg-[var(--pill-bg)] text-[var(--pill-text)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  OpenRouter
                </button>
                <button
                  type="button"
                  onClick={() => void switchEngine("puter")}
                  className={`whitespace-nowrap rounded-full px-2 py-1 sm:px-2.5 font-semibold transition-colors ${
                    engine === "puter"
                      ? "bg-[var(--pill-bg)] text-[var(--pill-text)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {loadingPuter ? "Puter..." : "Puter.js"}
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {engine === "openrouter" && activeModelObj && (
                  <button
                    type="button"
                    onClick={() => setShowKeyBox((v) => !v)}
                    title={
                      activeModelObj.routing_mode === "configured"
                        ? `Routing via ${activeModelObj.routing_provider} (${activeModelObj.target_model_id})`
                        : "Click to connect your OpenRouter API key"
                    }
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1.5 md:px-3 md:py-1 text-[11px] font-medium transition-colors ${
                      activeModelObj.routing_mode === "configured"
                        ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                        : activeModelObj.routing_mode === "public_relay"
                          ? "border-sky-600/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                          : "border-amber-600/40 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        activeModelObj.routing_mode === "configured"
                          ? "bg-emerald-500"
                          : activeModelObj.routing_mode === "public_relay"
                            ? "bg-sky-500"
                            : "bg-amber-500"
                      }`}
                    />
                    <KeyRound className="h-3 w-3 shrink-0 md:hidden" />
                    <span className="hidden md:inline">
                      {activeModelObj.routing_mode === "configured"
                        ? `Live: ${activeModelObj.routing_provider}`
                        : activeModelObj.routing_mode === "public_relay"
                          ? "Public ChatGPT Relay"
                          : "Connect OpenRouter Key"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setCompareMode((v) => !v)}
                  title="Compare two models side by side"
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1.5 sm:px-3 text-xs font-medium transition-all ${
                    compareMode
                      ? "border-[var(--pill-bg)] bg-[var(--pill-bg)] text-[var(--pill-text)]"
                      : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Compare</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowSettings((v) => !v)}
                  title="System prompt & temperature"
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1.5 sm:px-3 text-xs font-medium transition-all ${
                    showSettings
                      ? "border-[var(--pill-bg)] bg-[var(--pill-bg)] text-[var(--pill-text)]"
                      : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Params</span>
                </button>
              </div>
            </div>
          </div>

          {showKeyBox && (
            <div className="animate-fade-up relative z-20 shrink-0 border-b border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-3 sm:px-5 sm:py-3.5">
              <form
                onSubmit={(e) => void saveOpenRouterKey(e)}
                className="flex flex-wrap items-center gap-2 sm:gap-2.5"
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <KeyRound className="h-4 w-4 text-fuchsia-500" />
                  <span>OpenRouter API Key</span>
                </div>
                <input
                  type="password"
                  value={orKeyInput}
                  onChange={(e) => setOrKeyInput(e.target.value)}
                  placeholder="Paste OpenRouter key (sk-or-v1-...) to run Claude, Gemini, DeepSeek, Grok, GPT live"
                  className="min-w-0 w-full sm:w-auto sm:min-w-[240px] flex-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 py-1.5 text-xs outline-none focus:border-[var(--border-strong)]"
                />
                <button
                  type="submit"
                  disabled={keyBusy || !orKeyInput.trim()}
                  className="pill-solid rounded-full px-4 py-1.5 text-xs font-semibold disabled:opacity-50"
                >
                  {keyBusy ? "Verifying..." : "Verify & Connect"}
                </button>
                <Link
                  href="/admin"
                  className="pill-outline rounded-full px-3 py-1.5 text-[11px] font-medium"
                >
                  Admin Providers
                </Link>
              </form>
              {keyFeedback && (
                <div
                  className={`mt-2 text-xs ${
                    keyFeedback.ok
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {keyFeedback.text}
                </div>
              )}
            </div>
          )}

          {showSettings && (
            <div className="animate-fade-up grid gap-3 border-b border-[var(--border)] bg-[var(--bg-subtle)] px-5 py-3.5 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  System Persona / Instructions
                </label>
                <input
                  type="text"
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  className="w-full rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 py-1.5 text-xs outline-none focus:border-[var(--border-strong)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Temperature: {temperature}
                </label>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={temperature}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                  className="mt-2 w-full accent-fuchsia-500"
                />
              </div>
            </div>
          )}

          {/* Chat Canvas */}
          <div
            className={`relative z-10 flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6 ${
              compareMode ? "grid gap-4 lg:gap-5 lg:grid-cols-2" : ""
            }`}
          >
            <div className={compareMode ? "min-w-0 space-y-4" : "mx-auto min-w-0 max-w-3xl space-y-4 sm:space-y-5"}>
              {messages.length === 0 && (
                <div className="animate-fade-up flex min-h-[340px] flex-col items-center justify-center py-6 text-center">
                  <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--bg)] shadow-lg">
                    <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-fuchsia-500/20 via-rose-500/15 to-amber-400/20 blur-md" />
                    {activeModelObj ? (
                      <div className="relative">
                        <AiVendorLogo
                          vendor={activeModelObj.vendor}
                          modelId={activeModelObj.id}
                          size="lg"
                        />
                      </div>
                    ) : (
                      <Sparkles className="relative h-6 w-6 text-fuchsia-500" />
                    )}
                  </div>

                  <p className="font-editorial italic mt-5 text-xl text-[var(--text-muted)]">
                    Your Unified AI Command Canvas.
                  </p>
                  <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                    One Studio. Every Mind.
                  </h2>
                  <p className="mt-2 max-w-md text-xs leading-relaxed text-[var(--text-muted)]">
                    Switch any Free or Paid model with its brand logo above—or pick a quick mind below to start streaming.
                  </p>

                  {/* Quick-Switch Model Orbit Chips */}
                  {orbitModels.length > 0 && (
                    <div className="mt-5 flex flex-wrap justify-center gap-2">
                      {orbitModels.map((om) => {
                        const active = om.id === selectedModel;
                        return (
                          <button
                            key={om.id}
                            type="button"
                            onClick={() =>
                              setSelectedModel(
                                engine === "puter" ? resolvePuterModelId(om.id, puterModels) : om.id
                              )
                            }
                            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all ${
                              active
                                ? "border-[var(--pill-bg)] bg-[var(--pill-bg)] text-[var(--pill-text)] shadow-sm"
                                : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]"
                            }`}
                          >
                            <AiVendorLogo vendor={om.vendor} modelId={om.id} size="sm" />
                            <span>{om.name}</span>
                            <span
                              className={`text-[9px] font-bold uppercase ${
                                active
                                  ? "opacity-80"
                                  : om.tier === "free"
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-fuchsia-600 dark:text-fuchsia-300"
                              }`}
                            >
                              {om.tier === "free"
                                ? "FREE"
                                : formatPer1MTokens(om.output_price_per_1m_usd, currency)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {messages.map((m, idx) => {
                const msgModel = models.find((mod) => mod.id === m.model_id);
                return (
                  <div
                    key={m.id}
                    className={`animate-fade-up flex ${
                      m.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    {m.role === "user" ? (
                      <div className="max-w-[92%] sm:max-w-[85%] rounded-[20px] rounded-br-md bg-[var(--pill-bg)] px-3.5 py-2.5 sm:px-4 sm:py-3 text-sm text-[var(--pill-text)] shadow-sm">
                        <div className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</div>
                      </div>
                    ) : (
                      <div className="w-full min-w-0 max-w-full sm:max-w-[92%] rounded-[22px] sm:rounded-[24px] rounded-tl-md border border-[var(--border)] bg-[var(--bg)] p-3 sm:p-4 shadow-sm">
                        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
                          <div className="flex items-center gap-2">
                            <AiVendorLogo
                              vendor={msgModel?.vendor || ""}
                              modelId={m.model_id || ""}
                              size="sm"
                            />
                            <span className="text-xs font-bold tracking-tight">
                              {msgModel?.name || m.model_id || "Assistant"}
                            </span>
                            {m.billed_mode && (
                              <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                                {m.billed_mode === "free_quota"
                                  ? `Free Quota • ${(m.prompt_tokens || 0) + (m.completion_tokens || 0)} tok`
                                  : `${formatMoneyFromMicros(m.cost_micros || 0, currency)} • ${(m.prompt_tokens || 0) + (m.completion_tokens || 0)} tok`}
                              </span>
                            )}
                          </div>

                          {m.content && (
                            <div className="flex items-center gap-1 text-[var(--text-muted)]">
                              <button
                                type="button"
                                onClick={() => copyMessage(m.id, m.content)}
                                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]"
                                title="Copy reply"
                              >
                                {copiedMsgId === m.id ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                <span>{copiedMsgId === m.id ? "Copied" : "Copy"}</span>
                              </button>
                              {idx === messages.length - 1 && !streaming && (
                                <button
                                  type="button"
                                  onClick={() => void regenerateLast()}
                                  className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]"
                                  title="Regenerate reply"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  <span>Retry</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {m.reasoning && (
                          <details className="mb-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-subtle)] p-3 text-xs text-[var(--text-muted)]">
                            <summary className="cursor-pointer font-semibold">
                              Thinking / Reasoning Trace
                            </summary>
                            <pre className="mt-2 whitespace-pre-wrap font-mono text-[11px] leading-relaxed">
                              {m.reasoning}
                            </pre>
                          </details>
                        )}

                        {m.content ? (
                          <ChatMessageContent content={m.content} />
                        ) : (
                          <div className="flex items-center gap-2 py-2 text-xs text-[var(--text-muted)]">
                            <span className="h-2 w-2 animate-bounce rounded-full bg-fuchsia-500 [animation-delay:-0.3s]" />
                            <span className="h-2 w-2 animate-bounce rounded-full bg-rose-500 [animation-delay:-0.15s]" />
                            <span className="h-2 w-2 animate-bounce rounded-full bg-amber-400" />
                            <span className="ml-1 font-editorial italic text-sm">Thinking...</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {compareMode && (
              <div className="rounded-[24px] border border-[var(--border)] bg-[var(--bg)] p-4 shadow-sm">
                <div className="mb-3 flex items-center justify-between border-b border-[var(--border)] pb-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <AiVendorLogo
                      vendor={compareModelObj?.vendor || ""}
                      modelId={compareModel}
                      size="sm"
                    />
                    <span className="font-bold">{compareModelObj?.name || compareModel}</span>
                  </div>
                  {compareOutput?.usage && (
                    <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                      {compareOutput.usage}
                    </span>
                  )}
                </div>
                {compareOutput?.error ? (
                  <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                    {compareOutput.error}
                  </div>
                ) : compareOutput ? (
                  <div className="space-y-2 text-sm">
                    {compareOutput.reasoning && (
                      <details className="rounded-2xl border border-[var(--border)] bg-[var(--bg-subtle)] p-2.5 text-xs text-[var(--text-muted)]">
                        <summary className="cursor-pointer font-semibold">Reasoning trace</summary>
                        <pre className="mt-1.5 whitespace-pre-wrap font-mono text-[11px]">
                          {compareOutput.reasoning}
                        </pre>
                      </details>
                    )}
                    {compareOutput.text ? (
                      <ChatMessageContent content={compareOutput.text} />
                    ) : (
                      <div className="flex items-center gap-2 py-2 text-xs text-[var(--text-muted)]">
                        <span className="h-2 w-2 animate-bounce rounded-full bg-emerald-500" />
                        <span>Streaming comparison...</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                    Send a prompt to compare both models side-by-side.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* HTTP 402 Quota / Upstream Error Alert */}
          {quotaError && (
            <div className="animate-fade-up mx-4 mb-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{quotaError}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {engine === "openrouter" && (
                  <button
                    type="button"
                    onClick={() => void switchEngine("puter")}
                    className="pill-outline whitespace-nowrap rounded-full px-3 py-1.5 font-semibold"
                  >
                    Try via Puter.js Free
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowKeyBox(true)}
                  className="pill-outline whitespace-nowrap rounded-full px-3 py-1.5 font-semibold"
                >
                  Connect OpenRouter Key
                </button>
                <button
                  type="button"
                  onClick={() => setTopupOpen(true)}
                  className="pill-solid whitespace-nowrap rounded-full px-3.5 py-1.5 font-semibold"
                >
                  Top Up from {currency === "INR" ? "₹85" : "$0.99"}
                </button>
              </div>
            </div>
          )}

          {/* Floating Glass Command Dock */}
          <form onSubmit={(e) => void sendMessage(e)} className="safe-bottom relative z-20 shrink-0 px-2.5 pt-2 sm:p-4">
            <div className="mx-auto max-w-3xl rounded-[26px] border border-[var(--border-strong)] bg-[var(--bg)] p-2 shadow-lg transition-shadow focus-within:shadow-xl">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder={`Ask ${activeModelObj?.name || "any AI model"}...`}
                className="min-h-[44px] max-h-36 w-full resize-none bg-transparent px-3 py-2 text-sm outline-none sm:min-h-[56px]"
              />

              <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] px-2 pt-2">
                <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                  {activeModelObj && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 font-medium text-[var(--text)]">
                      <AiVendorLogo
                        vendor={activeModelObj.vendor}
                        modelId={activeModelObj.id}
                        size="sm"
                      />
                      <span className="hidden sm:inline">{activeModelObj.name}</span>
                    </span>
                  )}
                  <span className="hidden md:inline">
                    {input.trim() ? `~${Math.max(1, Math.ceil(input.length / 4))} tokens` : "Shift+Enter for newline"}
                  </span>
                </div>

                {streaming ? (
                  <button
                    type="button"
                    onClick={stopStreaming}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    className="pill-solid inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold uppercase tracking-wider disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send</span>
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function PlaygroundPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[var(--text-muted)]">Loading AI Studio...</div>}>
      <PlaygroundContent />
    </Suspense>
  );
}
