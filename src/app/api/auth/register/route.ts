import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getDb, type DbUser } from "@/lib/db";
import { hashPassword, sanitizeUser, setSessionCookieOnResponse } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { email?: string; password?: string; name?: string };
    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";
    const name = (body.name || email.split("@")[0] || "User").trim();

    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json({ error: "Password must be at least 6 characters." }, { status: 400 });
    }

    const db = getDb();
    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: string } | undefined;
    if (existing) {
      return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
    }

    const id = `usr_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
    const now = new Date();
    const resetAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
    const day = now.toISOString().slice(0, 10);

    db.prepare(`
      INSERT INTO users (
        id, email, name, password_hash, role, wallet_balance_micros,
        free_tokens_used_month, free_tokens_reset_at, free_tokens_used_today, free_tokens_day, created_at
      ) VALUES (?, ?, ?, ?, 'user', 0, 0, ?, 0, ?, ?)
    `).run(id, email, name, hashPassword(password), resetAt, day, now.toISOString());

    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as DbUser;
    const res = NextResponse.json({ user: sanitizeUser(user) }, { status: 201 });
    setSessionCookieOnResponse(res, user.id);
    return res;
  } catch {
    return NextResponse.json({ error: "Failed to register account." }, { status: 500 });
  }
}
