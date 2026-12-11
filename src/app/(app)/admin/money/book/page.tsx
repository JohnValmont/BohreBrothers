import Link from "next/link";
import { requireUser } from "@/lib/server/auth";
import { formatDateIN, toISODate } from "@/lib/core/dates";
import { formatINR } from "@/lib/core/money";
import type { Account } from "@/lib/core/owner-finance";
import { parseRange } from "@/lib/server/queries/analytics";
import { book } from "@/lib/server/queries/money";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Stat, Table, Td, Th, buttonClass } from "@/components/ui";
import { RangeFilter } from "@/components/admin/range-filter";
import { cn } from "@/lib/utils";

export const metadata = { title: "Cash & bank book" };
const MAX_LINES = 1000;

const KIND: Record<string, { label: string; tone: "good" | "bad" | "info" | "warn" | "neutral" }> = {
  receipt: { label: "Receipt", tone: "good" }, income: { label: "Income", tone: "good" }, expense: { label: "Expense", tone: "bad" },
  supplier: { label: "Supplier", tone: "bad" }, opening: { label: "Opening", tone: "info" }, capital: { label: "Capital", tone: "info" },
  drawing: { label: "Drawing", tone: "warn" }, transfer: { label: "Transfer", tone: "neutral" }, adjustment: { label: "Day close", tone: "warn" },
};

export default async function BookPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireUser("money.view");
  const sp = await searchParams;
  const account: Account = sp.account === "BANK" ? "BANK" : "CASH";
  const range = parseRange({ ...sp, preset: sp.preset ?? (sp.from || sp.to ? undefined : "month") });
  const b = await book(account, range.from, range.to);
  const lines = b.lines.slice(-MAX_LINES);
  const tab = (a: Account, label: string) => {
    const q = new URLSearchParams({ ...sp, account: a });
    return <Link href={`/admin/money/book?${q}`} aria-current={a === account ? "page" : undefined} className={cn("rounded-md px-3 py-1.5 text-sm", a === account ? "bg-brand text-brand-ink" : "text-ink-2 hover:bg-surface-2")}>{label}</Link>;
  };

  return (
    <>
      <PageHeader eyebrow={<Link href="/admin/money" className="hover:underline">Owner&apos;s money</Link>} title={account === "CASH" ? "Cash book" : "Bank book"}
        description="Every rupee in and out of the account, with the balance after each entry. Entries come from receipts, income and expense entries, supplier payments and owner entries." />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex rounded-lg border border-line bg-surface p-0.5" role="group" aria-label="Account">{tab("CASH", "Cash")}{tab("BANK", "Bank")}</div>
        <RangeFilter from={toISODate(range.from)} to={toISODate(range.to)} />
      </div>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Totals">
        <Stat label={`Opening on ${formatDateIN(range.from)}`} value={formatINR(b.opening)} />
        <Stat label="Money in" value={formatINR(b.inflow)} tone="good" />
        <Stat label="Money out" value={formatINR(b.outflow)} tone="bad" />
        <Stat label={`Closing on ${formatDateIN(range.to)}`} value={formatINR(b.closing)} tone={b.closing.isNegative() ? "bad" : undefined} />
      </section>
      <Card className="mt-4">
        <CardHeader title={range.label} description={`${b.lines.length} entr${b.lines.length === 1 ? "y" : "ies"}${b.lines.length > MAX_LINES ? `; the latest ${MAX_LINES} are shown` : ""}`}
          action={account === "CASH" ? <Link href="/admin/money/close" className={buttonClass("ghost", "sm")}>Day close</Link> : undefined} />
        {lines.length ? (
          <Table>
            <thead><tr><Th>Date</Th><Th>Type</Th><Th>Details</Th><Th align="right">In</Th><Th align="right">Out</Th><Th align="right">Balance</Th></tr></thead>
            <tbody>{lines.map((l, i) => {
              const k = KIND[l.kind] ?? { label: l.kind, tone: "neutral" as const };
              return (
                <tr key={i} className="hover:bg-surface-2/50">
                  <Td className="whitespace-nowrap text-ink-2">{formatDateIN(l.date)}</Td>
                  <Td><Badge tone={k.tone}>{k.label}</Badge></Td>
                  <Td className="max-w-sm"><Link href={l.link} className="block truncate hover:underline">{l.label}</Link></Td>
                  <Td align="right" className="text-good">{l.amount.gt(0) ? formatINR(l.amount) : ""}</Td>
                  <Td align="right">{l.amount.lt(0) ? formatINR(l.amount.abs()) : ""}</Td>
                  <Td align="right" className={cn("font-medium", l.running.isNegative() && "text-bad")}>{formatINR(l.running)}</Td>
                </tr>
              );
            })}</tbody>
          </Table>
        ) : <EmptyState title="No entries in this period" description="Pick a wider date range." />}
      </Card>
    </>
  );
}
