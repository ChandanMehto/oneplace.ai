import { NextResponse } from "next/server";
import { getSessionUser, sanitizeUser } from "@/lib/auth";
import { FREE_DAILY_TOKENS, FREE_MONTHLY_TOKENS } from "@/lib/config";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ user: null });
  }
  return NextResponse.json({
    user: sanitizeUser(user),
    limits: {
      free_monthly_tokens: FREE_MONTHLY_TOKENS,
      free_daily_tokens: FREE_DAILY_TOKENS,
    },
  });
}
