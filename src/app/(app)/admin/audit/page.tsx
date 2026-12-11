import type { Prisma } from "@prisma/client";
import { ScrollText } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { formatDateTimeIN } from "@/lib/core/dates";
import { Badge, Card, EmptyState, Input, PageHeader, Pagination, Select, Table, Td, Th, buttonClass } from "@/components/ui";

export const metadata = { title: "Audit log" };
const PAGE = 50;

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ entity?: string; entityId?: string; actor?: string; action?: string; q?: string; page?: string }> }) {
  await requireUser("audit.view");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const where: Prisma.AuditLogWhereInput = {
    ...(sp.entity ? { entity: sp.entity } : {}), ...(sp.entityId ? { entityId: sp.entityId } : {}), ...(sp.actor ? { actorId: sp.actor } : {}), ...(sp.action ? { action: sp.action } : {}),
    ...(sp.q?.trim() ? { summary: { contains: sp.q.trim(), mode: "insensitive" } } : {}),
  };
  const [rows, count, entities, actions, users] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { actor: { select: { name: true } } } }),
    db.auditLog.count({ where }),
    db.auditLog.findMany({ distinct: ["entity"], select: { entity: true }, orderBy: { entity: "asc" } }),
    db.auditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } }),
    db.user.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => k !== "page" && v) as [string, string][]);
  return (
    <>
      <PageHeader title="Audit log" description="Who did what and when. Entries cannot be edited or deleted from the app. Sensitive fields (passwords, encrypted KYC) are never stored here." />
      <Card>
        <form className="flex flex-wrap gap-3 border-b border-line p-4" role="search">
          <Input name="q" defaultValue={sp.q} placeholder="Search summary…" aria-label="Search audit log" className="max-w-xs" />
          <Select name="entity" defaultValue={sp.entity ?? ""} aria-label="Record type" className="w-44"><option value="">All records</option>{entities.map((e) => <option key={e.entity}>{e.entity}</option>)}</Select>
          <Select name="action" defaultValue={sp.action ?? ""} aria-label="Action" className="w-36"><option value="">All actions</option>{actions.map((a) => <option key={a.action}>{a.action}</option>)}</Select>
          <Select name="actor" defaultValue={sp.actor ?? ""} aria-label="User" className="w-44"><option value="">Everyone</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
          {sp.entityId && <input type="hidden" name="entityId" value={sp.entityId} />}
          <button className={buttonClass("secondary")}>Filter</button>
        </form>
        {rows.length ? (
          <Table>
            <thead><tr><Th>When</Th><Th>Who</Th><Th>Action</Th><Th>Record</Th><Th>Summary</Th><Th>Change</Th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className="align-top">
                <Td className="whitespace-nowrap text-ink-2">{formatDateTimeIN(r.createdAt)}</Td>
                <Td>{r.actor?.name ?? "System"}{r.ip && <span className="block font-mono text-[10px] text-ink-3">{r.ip}</span>}</Td>
                <Td><Badge tone={["delete", "cancel"].includes(r.action) ? "bad" : r.action === "login_failed" ? "warn" : "neutral"}>{r.action}</Badge></Td>
                <Td className="text-sm">{r.entity}{r.entityId && <a href={`/admin/audit?entity=${r.entity}&entityId=${r.entityId}`} className="block font-mono text-[10px] text-ink-3 hover:underline">{r.entityId.slice(0, 10)}…</a>}</Td>
                <Td className="max-w-md text-sm">{r.summary}</Td>
                <Td>{(r.before || r.after) ? <details className="text-xs"><summary className="cursor-pointer text-brand">view</summary><pre className="mt-1 max-h-60 max-w-md overflow-auto whitespace-pre-wrap rounded bg-surface-2 p-2">{JSON.stringify({ before: r.before, after: r.after }, null, 1)}</pre></details> : "—"}</Td>
              </tr>
            ))}</tbody>
          </Table>
        ) : <EmptyState icon={<ScrollText className="size-5" />} title="No matching entries" />}
        <Pagination page={page} pages={Math.ceil(count / PAGE)} hrefFor={(n) => `/admin/audit?${qs.toString()}&page=${n}`} />
      </Card>
    </>
  );
}
