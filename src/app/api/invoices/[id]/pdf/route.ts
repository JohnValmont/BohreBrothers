import { NextResponse } from "next/server";
import { getUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { loadInvoiceDoc } from "@/lib/server/queries/invoice";
import { renderInvoicePdf } from "@/lib/server/pdf/invoice-pdf";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user || !can(user.role, "billing.view")) return NextResponse.json({ error: "Not allowed" }, { status: user ? 403 : 401 });
  const { id } = await params;
  const data = await loadInvoiceDoc(id);
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const pdf = await renderInvoicePdf(data.doc, data.template);
  const name = `Invoice-${data.doc.number.replace(/\//g, "-")}.pdf`;
  const inline = new URL(req.url).searchParams.get("download") !== "1";
  return new NextResponse(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`, "Cache-Control": "private, no-store" } });
}
