import { NextResponse, type NextRequest } from "next/server";
import { fileTypeFromBuffer } from "file-type";
import { getUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { sameOrigin } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { audit } from "@/lib/server/audit";
import { visionConfigured } from "@/lib/server/vision";
import { readPaperBill } from "@/lib/server/paper-bill-vision";
import { checkPaperBill } from "@/lib/core/paper-bill";
import { istDateString } from "@/lib/core/dates";

/** Reads a photo of a handwritten bill with Claude. Same guards as the ID-card reader. Nothing is saved here. */
export async function POST(req: NextRequest) {
  const user = await getUser();
  if (!user || !can(user.role, "billing.create")) return NextResponse.json({ error: "Not allowed" }, { status: user ? 403 : 401 });
  if (!sameOrigin(req)) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  if (!visionConfigured()) return NextResponse.json({ error: "AI reading is not set up (ANTHROPIC_API_KEY missing). Handwriting can only be read with AI; type the bill in instead." }, { status: 501 });
  if (!rateLimit(`vision:${user.id}`, 30, 60 * 60 * 1000)) return NextResponse.json({ error: "Too many scans this hour. Try again later." }, { status: 429 });
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0 || file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Attach one image under 5 MB." }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  const type = await fileTypeFromBuffer(buf);
  if (!type || !["image/jpeg", "image/png", "image/webp"].includes(type.mime)) return NextResponse.json({ error: "Only JPG, PNG or WebP photos." }, { status: 400 });
  try {
    const { isSaleBill, bill } = await readPaperBill(buf, type.mime as "image/jpeg");
    await audit({ actorId: user.id, action: "ocr", entity: "Scan", summary: `AI read a paper bill${bill.billNo ? ` no. ${bill.billNo}` : ""}` });
    return NextResponse.json({ isSaleBill, bill, checks: checkPaperBill(bill, istDateString()) });
  } catch (e) {
    console.error("[paper-bill]", e);
    return NextResponse.json({ error: "AI reading failed. Try a clearer, flat, well-lit photo." }, { status: 502 });
  }
}
