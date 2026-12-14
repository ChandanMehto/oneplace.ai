import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getDb, refreshUserFreeQuotaCounters, type DbApiKey, type DbUser } from "./db";

const SESSION_COOKIE = "om_session";
const SESSION_SECRET = process.env.SESSION_SECRET || "omnimodel-dev-secret-change-in-production";

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function signSessionToken(userId: string): string {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 14; // 14 days
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid: string;
      exp: number;
    };
    if (!parsed.uid || parsed.exp < Date.now()) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<DbUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const uid = verifySessionToken(token);
  if (!uid) return null;
  const db = getDb();
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(uid) as DbUser | undefined;
  if (!user) return null;
  return refreshUserFreeQuotaCounters(user);
}

export function setSessionCookieOnResponse(
  res: Response,
  userId: string
): void {
  const token = signSessionToken(userId);
  const maxAge = 60 * 60 * 24 * 14;
  res.headers.append(
    "Set-Cookie",
    `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`
  );
}

export function clearSessionCookieOnResponse(res: Response): void {
  res.headers.append(
    "Set-Cookie",
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

export function generateApiKey(prefix = "om_live_"): { raw: string; prefix: string; hash: string } {
  const rand = crypto.randomBytes(20).toString("hex");
  const raw = `${prefix}${rand}`;
  return {
    raw,
    prefix: raw.slice(0, 17),
    hash: hashApiKey(raw),
  };
}

export function extractBearerOrApiKey(headers: Headers): string | null {
  const auth = headers.get("authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  const xApiKey = headers.get("x-api-key") || headers.get("anthropic-api-key") || headers.get("x-goog-api-key");
  return xApiKey ? xApiKey.trim() : null;
}

export function authenticateApiKey(headers: Headers): { user: DbUser; apiKey: DbApiKey } | null {
  const rawKey = extractBearerOrApiKey(headers);
  if (!rawKey) return null;
  const db = getDb();
  const keyHash = hashApiKey(rawKey);
  const apiKey = db
    .prepare("SELECT * FROM api_keys WHERE key_hash = ? AND active = 1")
    .get(keyHash) as DbApiKey | undefined;
  if (!apiKey) return null;
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(apiKey.user_id) as DbUser | undefined;
  if (!user) return null;
  return { user: refreshUserFreeQuotaCounters(user), apiKey };
}

export function sanitizeUser(user: DbUser) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    wallet_balance_micros: user.wallet_balance_micros,
    free_tokens_used_month: user.free_tokens_used_month,
    free_tokens_reset_at: user.free_tokens_reset_at,
    free_tokens_used_today: user.free_tokens_used_today,
    free_tokens_day: user.free_tokens_day,
    has_openrouter_key: Boolean(user.openrouter_api_key && user.openrouter_api_key.trim().length > 0),
    created_at: user.created_at,
  };
}
