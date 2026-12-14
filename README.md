# OmniModel — Unified AI Playground, Micro-Topup Wallet & API Gateway

A full-stack SaaS platform inspired by **freemodel.in**, combining:
- **Unified Web AI Playground** (`/playground`) to chat with and compare **Free** and **Paid** AI models in one place
- **Prepaid Micro Top-Up & Recharge Wallet** (`/wallet`) with 1M free monthly tokens, instant small recharges (from $0.99 / ₹85), promo vouchers, UPI/Card/USDT checkout UI, and strict `HTTP 402` spend protection
- **OpenAI & Anthropic-Compatible API Gateway** (`/v1/models`, `/v1/chat/completions`, `/v1/messages`) for Cursor, Cline, Claude Code, and custom apps
- **Developer Hub** (`/dashboard`) with API key generation, per-key spend caps, and CSV usage exports
- **Admin Console** (`/admin`) to connect live upstream keys (OpenRouter, OpenAI, Anthropic, Google Gemini, DeepSeek, Groq), edit model tiers/pricing, and grant user credits

## Quick Start

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and click **Try 1-Click Demo Account** (or **1-Click Admin**).

### Default Demo Accounts (seeded automatically in `data/omnimodel.db`)
- **Demo User:** `demo@omnimodel.ai` / `demo1234` ($2.50 wallet + 1M free monthly quota + demo API key `om_live_demo_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c`)
- **Admin User:** `admin@omnimodel.ai` / `admin1234`
- **Promo Codes:** `WELCOME50` (+$0.50), `FREEMODEL` (+$1.00), `TOPUP2X` (+$2.00)

### Connecting Real AI Models
Out of the box, OmniModel runs with an intelligent built-in Sandbox Engine so every UI and API flow works with zero setup. To route requests to live upstream AI models:
1. Sign in as **Admin** and go to `/admin`, OR set keys in `.env.local` (see `.env.example`).
2. Paste an **OpenRouter API Key** (universal fallback for all models) or direct keys for **OpenAI**, **Anthropic**, **Google Gemini**, **DeepSeek**, or **Groq**.
