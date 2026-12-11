import Link from "next/link";
import type { DocCategory, Prisma } from "@prisma/client";
import { FileText } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { formatDateTimeIN } from "@/lib/core/dates";
import { Badge, Card, EmptyState, Input, PageHeader, Pagination, Select, Table, Td, Th, buttonClass } from "@/components/ui";

export const metadata = { title: "Document vault" };
const PAGE = 40;
const CATS: DocCategory[] = ["PHOTO", "AADHAAR", "PAN", "ADDRESS_PROOF", "RC", "INSURANCE", "INVOICE", "BANK", "EXPENSE_RECEIPT", "PURCHASE_BILL", "OTHER"];

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ q?: string; cat?: string; page?: string }> }) {
  await requireUser("customers.view");
  const { q = "", cat = "", page: p } = await searchParams;
  const page = Math.max(1, Number(p) || 1);
  const where: Prisma.DocumentWhereInput = {
    ...(cat ? { category: cat as DocCategory } : {}),
    ...(q.trim() ? { OR: [{ title: { contains: q.trim(), mode: "insensitive" } }, { fileName: { contains: q.trim(), mode: "insensitive" } }, { customer: { name: { contains: q.trim(), mode: "insensitive" } } }] } : {}),
  };
  const [rows, count, total] = await Promise.all([
    db.document.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { customer: { select: { id: true, name: true } }, transaction: { select: { id: true, category: { select: { name: true } } } } } }),
    db.document.count({ where }),
    db.document.aggregate({ _sum: { size: true }, _count: true }),
  ]);
  return (
    <>
      <PageHeader title="Document vault" description={`KYC, insurance, RC, receipts and bills — encrypted at rest (AES-256-GCM) and served only to signed-in staff with permission. ${total._count} files, ${((total._sum.size ?? 0) / 1048576).toFixed(1)} MB.`} />
      <Card>
        <form className="flex flex-wrap gap-3 border-b border-line p-4" role="search">
          <Input name="q" defaultValue={q} placeholder="Title, file name or customer…" aria-label="Search documents" className="max-w-sm" />
          <Select name="cat" defaultValue={cat} aria-label="Category" className="w-48"><option value="">All categories</option>{CATS.map((c) => <option key={c} value={c}>{c.replace("_", " ").toLowerCase()}</option>)}</Select>
          <button className={buttonClass("secondary")}>Filter</button>
        </form>
        {rows.length ? (
          <Table>
            <thead><tr><Th>Document</Th><Th>Category</Th><Th>Linked to</Th><Th align="right">Size</Th><Th>Uploaded</Th></tr></thead>
            <tbody>{rows.map((d) => (
              <tr key={d.id}>
                <Td><a href={`/api/files/${d.id}`} target="_blank" rel="noreferrer" className="font-medium hover:underline">{d.title}</a><span className="block text-xs text-ink-3">{d.fileName}</span></Td>
                <Td><Badge>{d.category.replace("_", " ").toLowerCase()}</Badge></Td>
                <Td>{d.customer ? <Link href={`/admin/customers/${d.customer.id}`} className="hover:underline">{d.customer.name}</Link> : d.transaction ? <Link href="/admin/finance" className="hover:underline">{d.transaction.category.name} entry</Link> : "—"}</Td>
                <Td align="right" className="num">{(d.size / 1024).toFixed(0)} KB</Td>
                <Td className="text-ink-2">{formatDateTimeIN(d.createdAt)}<span className="block text-xs">{d.uploadedBy ?? ""}</span></Td>
              </tr>
            ))}</tbody>
          </Table>
        ) : <EmptyState icon={<FileText className="size-5" />} title="No documents" description="Upload KYC and papers from a customer's profile, or attach receipts to expense entries." />}
        <Pagination page={page} pages={Math.ceil(count / PAGE)} hrefFor={(n) => `/admin/documents?q=${encodeURIComponent(q)}&cat=${cat}&page=${n}`} />
      </Card>
    </>
  );
}
