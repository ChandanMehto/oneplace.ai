"use client";

import React, { useState } from "react";

interface IconSpec {
  key: string;
  url: string;
  mono?: boolean;
  bg: string;
}

const CDN_BASE = "https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@latest/icons";

export function getVendorIconSpec(vendor: string, modelId = ""): IconSpec {
  const v = `${vendor} ${modelId}`.toLowerCase();
  if (v.includes("openai") || v.includes("gpt-") || v.includes("o3-") || v.includes("o1")) {
    return { key: "openai", url: `${CDN_BASE}/openai.svg`, mono: true, bg: "bg-emerald-500/10" };
  }
  if (v.includes("claude") || v.includes("anthropic")) {
    return { key: "claude", url: `${CDN_BASE}/claude-color.svg`, bg: "bg-orange-500/10" };
  }
  if (v.includes("gemma")) {
    return { key: "gemma", url: `${CDN_BASE}/gemma-color.svg`, bg: "bg-sky-500/10" };
  }
  if (v.includes("gemini")) {
    return { key: "gemini", url: `${CDN_BASE}/gemini-color.svg`, bg: "bg-sky-500/10" };
  }
  if (v.includes("google")) {
    return { key: "google", url: `${CDN_BASE}/google-color.svg`, bg: "bg-sky-500/10" };
  }
  if (v.includes("deepseek")) {
    return { key: "deepseek", url: `${CDN_BASE}/deepseek-color.svg`, bg: "bg-indigo-500/10" };
  }
  if (v.includes("xai") || v.includes("x-ai") || v.includes("grok") || v.includes("spacexsi")) {
    return { key: "grok", url: `${CDN_BASE}/grok.svg`, mono: true, bg: "bg-zinc-500/10" };
  }
  if (v.includes("meta") || v.includes("llama")) {
    return { key: "meta", url: `${CDN_BASE}/meta-color.svg`, bg: "bg-blue-500/10" };
  }
  if (v.includes("qwen") || v.includes("alibaba")) {
    return { key: "qwen", url: `${CDN_BASE}/qwen-color.svg`, bg: "bg-violet-500/10" };
  }
  if (v.includes("mistral") || v.includes("pixtral") || v.includes("codestral")) {
    return { key: "mistral", url: `${CDN_BASE}/mistral-color.svg`, bg: "bg-amber-500/10" };
  }
  if (v.includes("nvidia") || v.includes("nemotron")) {
    return { key: "nvidia", url: `${CDN_BASE}/nvidia-color.svg`, bg: "bg-lime-500/10" };
  }
  if (v.includes("perplexity") || v.includes("sonar")) {
    return { key: "perplexity", url: `${CDN_BASE}/perplexity-color.svg`, bg: "bg-teal-500/10" };
  }
  if (v.includes("baidu") || v.includes("ernie")) {
    return { key: "baidu", url: `${CDN_BASE}/baidu-color.svg`, bg: "bg-blue-500/10" };
  }
  if (v.includes("zhipu") || v.includes("glm") || v.includes("z-ai")) {
    return { key: "chatglm", url: `${CDN_BASE}/chatglm-color.svg`, bg: "bg-cyan-500/10" };
  }
  if (v.includes("cohere") || v.includes("command")) {
    return { key: "cohere", url: `${CDN_BASE}/cohere-color.svg`, bg: "bg-emerald-500/10" };
  }
  if (v.includes("openrouter")) {
    return { key: "openrouter", url: `${CDN_BASE}/openrouter.svg`, mono: true, bg: "bg-fuchsia-500/10" };
  }
  return { key: "openrouter", url: `${CDN_BASE}/openrouter.svg`, mono: true, bg: "bg-rose-500/10" };
}

export function AiVendorLogo({
  vendor,
  modelId = "",
  size = "md",
}: {
  vendor: string;
  modelId?: string;
  size?: "sm" | "md" | "lg";
}) {
  const spec = getVendorIconSpec(vendor, modelId);
  const [failed, setFailed] = useState(false);

  const boxCls =
    size === "sm"
      ? "h-5 w-5 rounded-md"
      : size === "lg"
        ? "h-8 w-8 rounded-xl"
        : "h-6 w-6 rounded-lg";
  const imgCls = size === "sm" ? "h-3.5 w-3.5" : size === "lg" ? "h-5 w-5" : "h-4 w-4";

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border border-black/5 dark:border-white/10 transition-transform duration-200 hover:scale-110 ${boxCls} ${spec.bg}`}
      aria-hidden="true"
    >
      {!failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={spec.url}
          alt={vendor || spec.key}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className={`${imgCls} object-contain ${spec.mono ? "dark:invert" : ""}`}
        />
      ) : (
        <svg viewBox="0 0 24 24" className={`${imgCls} text-[var(--text)]`} fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="2.5" fill="currentColor" />
        </svg>
      )}
    </span>
  );
}
