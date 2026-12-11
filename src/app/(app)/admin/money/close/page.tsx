import Link from "next/link";
import { requireUser } from "@/lib/server/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/server/db";
import { formatDateIN, todayIST, toISODate } from "@/lib/core/dates";
import { formatINR } from "@/lib/core/money";
import { dayCashTotals } from "@/lib/server/queries/money";
import { Alert, Badge, Card, CardHeader, EmptyState, PageHeader, Stat, Table, Td, Th } from "@/components/ui";
import { ActionButton } from "@/components/admin/form-dialog";
import { reopenDayClose } from "../actions";
import { CloseForm } from "./close-form";

export const metadata = { title: "Day close" };

export default async function DayClosePage() {
  const user = await requireUser("cash.close");
  const owner = can(user.role, "money.view");
  const manage = can(user.role, "money.manage");
  const today = todayIST();
  const [todayClose, history, totals] = await Promise.all([
    db.cashClose.findUnique({ where: { date: today } }),
    db.cashClose.findMany({ orderBy: { date: "desc" }, take: 31 }),
    owner ? dayCashTotals(today) : null,
  ]);

  return (
    <>
      <PageHeader eyebrow={owner ? <Link href="/admin/money" className="hover:underline">Owner&apos;s money</Link> : "Money"} title="Day close"
        description="At closing time, count the cash drawer. The app compares the count with the cash book and records any shortage or excess, so the book always matches the drawer." />
      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr] [&>*]:min-w-0">
        <Card>
          <CardHeader title={todayClose ? `Today is closed` : "Close a day"} description={todayClose ? `Closed by ${todayClose.closedByName ?? "—"}. You can still close an earlier day that was missed.` : "Enter the number of notes of each kind. The total fills in by itself."} />
          <div className="p-4"><CloseForm date={toISODate(today)} max={toISODate(today)} /></div>
        </Card>
        {totals ? (
          <Card>
            <CardHeader title="Today in the cash book" description="Visible to the owner and accountant only. Staff count blind." />
            <div className="grid grid-cols-2 gap-3 p-4">
              <Stat label="Opening cash" value={formatINR(totals.opening, { decimals: 0 })} />
              <Stat label="Cash received" value={formatINR(totals.inflow, { decimals: 0 })} tone="good" />
              <Stat label="Cash paid out" value={formatINR(totals.outflow, { decimals: 0 })} tone="bad" />
              <Stat label={todayClose ? "In drawer after close" : "Should be in drawer"} value={formatINR(totals.expected, { decimals: 0 })} />
            </div>
            {totals.lines.length > 0 && (
              <ul className="divide-y divide-line border-t border-line text-sm">
                {totals.lines.slice(0, 12).map((l, i) => (
                  <li key={i} className="flex justify-between gap-3 px-4 py-2"><span className="truncate text-ink-2">{l.label}</span><span className={`num ${l.amount.isNegative() ? "" : "text-good"}`}>{l.amount.isNegative() ? "−" : "+"}{formatINR(l.amount.abs())}</span></li>
                ))}
              </ul>
            )}
          </Card>
        ) : (
          <Alert tone="info" title="Blind count">Count what is actually in the drawer. The owner sees whether it matches the book.</Alert>
        )}
      </div>

      <Card className="mt-4">
        <CardHeader title="Recent day closes" />
        {history.length ? (
          <Table>
            <thead><tr><Th>Day</Th><Th>Closed by</Th><Th align="right">Counted</Th>{owner && <><Th align="right">Book</Th><Th align="right">Difference</Th></>}<Th>Note</Th>{manage && <Th />}</tr></thead>
            <tbody>{history.map((c) => (
              <tr key={c.id}>
                <Td className="whitespace-nowrap">{formatDateIN(c.date)}</Td>
                <Td className="text-ink-2">{c.closedByName ?? "—"}</Td>
                <Td align="right">{formatINR(c.counted)}</Td>
                {owner && <>
                  <Td align="right" className="text-ink-2">{formatINR(c.expected)}</Td>
                  <Td align="right">{c.variance.isZero() ? <Badge tone="good">Matched</Badge> : <Badge tone={c.variance.isNegative() ? "bad" : "warn"}>{c.variance.isNegative() ? "Short" : "Excess"} {formatINR(c.variance.abs())}</Badge>}</Td>
                </>}
                <Td className="max-w-xs truncate text-ink-3">{c.notes ?? ""}</Td>
                {manage && <Td align="right"><ActionButton variant="ghost" action={reopenDayClose.bind(null, c.id)} confirmText={`Reopen ${formatDateIN(c.date)}? Its shortage/excess entry is removed and the day can be counted again.`}>Reopen</ActionButton></Td>}
              </tr>
            ))}</tbody>
          </Table>
        ) : <EmptyState title="No days closed yet" />}
      </Card>
    </>
  );
}
