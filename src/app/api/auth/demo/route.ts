import { NextResponse } from "next/server";
import { getDb, refreshUserFreeQuotaCounters, type DbUser } from "@/lib/db";
import { sanitizeUser, setSessionCookieOnResponse } from "@/lib/auth";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { role?: "user" | "admin" };
  const email = body.role === "admin" ? "admin@omnimodel.ai" : "demo@omnimodel.ai";
  const db = getDb();
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as DbUser | undefined;
  if (!user) {
    return NextResponse.json({ error: "Demo account not found." }, { status: 404 });
  }
  const refreshed = refreshUserFreeQuotaCounters(user);
  const res = NextResponse.json({ user: sanitizeUser(refreshed) });
  setSessionCookieOnResponse(res, refreshed.id);
  return res;
}
