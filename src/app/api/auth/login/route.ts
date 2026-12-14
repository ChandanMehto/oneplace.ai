import { NextResponse } from "next/server";
import { getDb, refreshUserFreeQuotaCounters, type DbUser } from "@/lib/db";
import { sanitizeUser, setSessionCookieOnResponse, verifyPassword } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { email?: string; password?: string };
    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";

    const db = getDb();
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as DbUser | undefined;
    if (!user || !verifyPassword(password, user.password_hash)) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const refreshed = refreshUserFreeQuotaCounters(user);
    const res = NextResponse.json({ user: sanitizeUser(refreshed) });
    setSessionCookieOnResponse(res, refreshed.id);
    return res;
  } catch {
    return NextResponse.json({ error: "Login failed." }, { status: 500 });
  }
}
