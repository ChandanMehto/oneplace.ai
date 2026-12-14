import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb, type DbProviderConfig } from "@/lib/db";
import { testProviderKey } from "@/lib/openrouter";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const body = (await req.json()) as { provider: string; api_key?: string };
  if (!body.provider) {
    return NextResponse.json({ error: "provider is required." }, { status: 400 });
  }

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM provider_configs WHERE provider = ?")
    .get(body.provider) as DbProviderConfig | undefined;

  if (!row) {
    return NextResponse.json({ error: "Unknown provider." }, { status: 404 });
  }

  const keyToTest = body.api_key && body.api_key.trim() ? body.api_key.trim() : row.api_key;
  const result = await testProviderKey({
    provider: row.provider,
    baseUrl: row.base_url,
    apiKey: keyToTest,
  });

  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
