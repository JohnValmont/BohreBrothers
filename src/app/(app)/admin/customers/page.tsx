import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Users } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { blindIndex } from "@/lib/server/crypto";
import { isValidAadhaar, isValidPAN, maskAadhaar } from "@/lib/core/ids";
import { formatDateIN } from "@/lib/core/dates";
import { Badge, Card, EmptyState, Input, LinkButton, PageHeader, Pagination, Table, Td, Th, buttonClass } from "@/components/ui";

export const metadata = { title: "Customers" };
const PAGE = 25;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const user = await requireUser("customers.view");
  const { q = "", page: p } = await searchParams;
  const page = Math.max(1, Number(p) || 1);
  const term = q.trim();
  const digits = term.replace(/\s/g, "");
  const or: Prisma.CustomerWhereInput[] = term ? [
    { name: { contains: term, mode: "insensitive" } }, { phone: { contains: digits } }, { city: { contains: term, mode: "insensitive" } },
    ...(isValidAadhaar(digits) ? [{ aadhaarHash: blindIndex(digits) }] : []),
    ...(isValidPAN(term.toUpperCase()) ? [{ panHash: blindIndex(term.toUpperCase()) }] : []),
    { sales: { some: { unit: { chassisNo: { contains: term.toUpperCase() } } } } },
  ] : [];
  const where: Prisma.CustomerWhereInput = term ? { OR: or } : {};
  const [rows, count] = await Promise.all([
    db.customer.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { _count: { select: { sales: true } }, emiPlans: { where: { status: { in: ["ACTIVE", "DEFAULTED"] } }, select: { id: true } } } }),
    db.customer.count({ where }),
  ]);
  return (
    <>
      <PageHeader title="Customers" description="Search by name, mobile, city, chassis number, or an exact Aadhaar/PAN."
        actions={<>{can(user.role, "reports.export") && <a href="/api/export/customers?format=xlsx" className={buttonClass("secondary")}>Excel</a>}{can(user.role, "customers.edit") && <LinkButton href="/admin/customers/new" variant="accent">Add customer</LinkButton>}</>} />
      <Card>
        <form className="border-b border-line p-4" role="search"><Input name="q" defaultValue={q} placeholder="Name, mobile, chassis, Aadhaar or PAN…" aria-label="Search customers" className="max-w-md" /></form>
        {rows.length ? (
          <Table>
            <thead><tr><Th>Customer</Th><Th>Mobile</Th><Th>City</Th><Th>KYC</Th><Th align="right">Vehicles</Th><Th>Since</Th></tr></thead>
            <tbody>{rows.map((c) => (
              <tr key={c.id} className="hover:bg-surface-2/50">
                <Td><Link href={`/admin/customers/${c.id}`} className="font-medium hover:underline">{c.name}</Link>{c.emiPlans.length > 0 && <Badge tone="info" className="ml-2">EMI</Badge>}</Td>
                <Td className="num">{c.phone}</Td>
                <Td className="text-ink-2">{c.city ?? "—"}</Td>
                <Td>{c.aadhaarLast4 ? <span className="font-mono text-xs text-ink-2">{maskAadhaar(c.aadhaarLast4)}</span> : <Badge tone="warn">Pending</Badge>}</Td>
                <Td align="right">{c._count.sales}</Td>
                <Td className="text-ink-2">{formatDateIN(c.createdAt)}</Td>
              </tr>))}
            </tbody>
          </Table>
        ) : <EmptyState icon={<Users className="size-5" />} title={term ? "No customer matches" : "No customers yet"} description={term ? "Check the spelling or search by mobile number." : "Customers are added when you create a bill, or here."} />}
        <Pagination page={page} pages={Math.ceil(count / PAGE)} hrefFor={(n) => `/admin/customers?q=${encodeURIComponent(q)}&page=${n}`} />
      </Card>
    </>
  );
}
