import { NextResponse } from "next/server";
import { getDb, refreshUserFreeQuotaCounters, type DbUser } from "@/lib/db";
import { sanitizeUser, setSessionCookieOnResponse } from "@/lib/auth";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { role?: "user" | "admin" };
  const primaryEmail = body.role === "admin" ? "admin@oneplace.ai" : "demo@oneplace.ai";
  const legacyEmail = body.role === "admin" ? "admin@omnimodel.ai" : "demo@omnimodel.ai";
  const db = getDb();
  const user = (db.prepare("SELECT * FROM users WHERE email = ?").get(primaryEmail) ||
    db.prepare("SELECT * FROM users WHERE email = ?").get(legacyEmail)) as DbUser | undefined;
  if (!user) {
    return NextResponse.json({ error: "Demo account not found." }, { status: 404 });
  }
  const refreshed = refreshUserFreeQuotaCounters(user);
  const res = NextResponse.json({ user: sanitizeUser(refreshed) });
  setSessionCookieOnResponse(res, refreshed.id);
  return res;
}
