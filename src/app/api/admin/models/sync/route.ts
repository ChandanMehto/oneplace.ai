import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { syncOpenRouterCatalog } from "@/lib/openrouter";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { markup_pct?: number };
    const result = await syncOpenRouterCatalog(Number(body.markup_pct || 0));
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to sync OpenRouter catalog." },
      { status: 502 }
    );
  }
}
