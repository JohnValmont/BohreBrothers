import Link from "next/link";
import { Bell } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { formatDateTimeIN } from "@/lib/core/dates";
import { Badge, Card, EmptyState, PageHeader, Pagination } from "@/components/ui";
import { ActionButton } from "@/components/admin/form-dialog";
import { markRead } from "./actions";

export const metadata = { title: "Notifications" };
const PAGE = 40;
const KIND: Record<string, { label: string; tone: "bad" | "warn" | "info" | "good" | "neutral" }> = {
  EMI_OVERDUE: { label: "EMI overdue", tone: "bad" }, EMI_DUE: { label: "EMI due today", tone: "warn" }, EMI_UPCOMING: { label: "EMI upcoming", tone: "info" },
  FOLLOW_UP: { label: "Follow-up", tone: "info" }, SERVICE_DUE: { label: "Service due", tone: "neutral" }, INSURANCE_RENEWAL: { label: "Insurance renewal", tone: "warn" }, NEW_LEAD: { label: "New lead", tone: "good" },
};

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ all?: string; page?: string }> }) {
  const user = await requireUser();
  const { all, page: p } = await searchParams;
  const page = Math.max(1, Number(p) || 1);
  const where = { OR: [{ userId: null }, { userId: user.id }], ...(all ? {} : { readAt: null }) };
  const [rows, count] = await Promise.all([db.notification.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE }), db.notification.count({ where })]);
  return (
    <>
      <PageHeader title="Notifications" description="Generated daily by the reminder scheduler (EMI, follow-ups, service, insurance) and instantly for new website leads."
        actions={<><Link href={all ? "/admin/notifications" : "/admin/notifications?all=1"} className="text-sm text-ink-2 hover:underline">{all ? "Show unread" : "Show all"}</Link>{!all && rows.length > 0 && <ActionButton action={markRead.bind(null, undefined)}>Mark all read</ActionButton>}</>} />
      <Card>
        {rows.length ? (
          <ul className="divide-y divide-line">{rows.map((n) => {
            const k = KIND[n.kind] ?? { label: n.kind, tone: "neutral" as const };
            const log = (n.deliveryLog as { channel: string; ok: boolean; error?: string }[]) ?? [];
            return (
              <li key={n.id} className={`flex items-start justify-between gap-4 px-5 py-4 ${n.readAt ? "opacity-60" : ""}`}>
                <div>
                  <div className="flex items-center gap-2"><Badge tone={k.tone}>{k.label}</Badge><span className="text-xs text-ink-3">{formatDateTimeIN(n.createdAt)}</span></div>
                  <p className="mt-1 font-medium">{n.link ? <Link href={n.link} className="hover:underline">{n.title}</Link> : n.title}</p>
                  <p className="text-sm text-ink-2">{n.body}</p>
                  {log.length > 0 && <p className="mt-1 text-xs text-ink-3">{log.map((l) => `${l.channel}: ${l.ok ? "sent" : `not sent (${l.error})`}`).join(" · ")}</p>}
                </div>
                {!n.readAt && <ActionButton variant="ghost" action={markRead.bind(null, n.id)}>Mark read</ActionButton>}
              </li>
            );
          })}</ul>
        ) : <EmptyState icon={<Bell className="size-5" />} title="You're all caught up" />}
        <Pagination page={page} pages={Math.ceil(count / PAGE)} hrefFor={(n) => `/admin/notifications?${all ? "all=1&" : ""}page=${n}`} />
      </Card>
    </>
  );
}
