import { NextResponse, type NextRequest } from "next/server";
import { assertPermission, AuthError } from "@/lib/server/auth";
import { transactionSchema } from "@/lib/validation";
import { createTransaction } from "@/lib/server/services/finance";
import { sameOrigin } from "@/lib/server/http";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  try {
    const user = await assertPermission("finance.edit");
    const body = (await req.json()) as { items?: unknown[] };
    const items = Array.isArray(body.items) ? body.items.slice(0, 200) : [];
    const results = [];
    for (const raw of items) {
      const parsed = transactionSchema.safeParse(raw);
      const ref = (raw as { clientRef?: string })?.clientRef ?? "";
      if (!parsed.success || !parsed.data.clientRef) { results.push({ clientRef: ref, ok: false, error: "invalid" }); continue; }
      try { await createTransaction(parsed.data, user); results.push({ clientRef: ref, ok: true }); }
      catch (e) { results.push({ clientRef: ref, ok: false, error: (e as Error).message }); }
    }
    return NextResponse.json({ results });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
