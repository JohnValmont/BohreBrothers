"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Textarea } from "@/components/ui";
import { useToast } from "@/components/admin/toast";
import { formatINR } from "@/lib/core/money";
import { submitDayClose } from "../actions";

const NOTES = [500, 200, 100, 50, 20, 10] as const;

/**
 * Blind count: whoever closes the day counts the drawer note by note and never sees what the book expects,
 * so the count cannot be bent to match. The owner sees the difference afterwards.
 */
export function CloseForm({ date, max }: { date: string; max: string }) {
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [coins, setCoins] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const total = useMemo(() => {
    const paise = NOTES.reduce((a, n) => a + n * 100 * (Number.parseInt(counts[n] || "0", 10) || 0), 0) + Math.round((Number(coins) || 0) * 100);
    return (paise / 100).toFixed(2);
  }, [counts, coins]);

  return (
    <form className="space-y-5" noValidate action={(f) => start(async () => {
      f.set("counted", total);
      const r = await submitDayClose(f);
      if (r.ok) { toast(r.message ?? "Day closed"); setCounts({}); setCoins(""); setErrors({}); router.refresh(); }
      else { setErrors(r.fields ?? {}); toast(r.error, "bad"); }
    })}>
      <Field label="Day" htmlFor="close-date" error={errors.date} className="max-w-xs">
        <Input id="close-date" name="date" type="date" defaultValue={date} max={max} />
      </Field>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Count the drawer</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {NOTES.map((n) => (
            <Field key={n} label={`₹${n} notes`} htmlFor={`n${n}`}>
              <Input id={`n${n}`} inputMode="numeric" pattern="[0-9]*" value={counts[n] ?? ""} placeholder="0"
                onChange={(e) => setCounts((c) => ({ ...c, [n]: e.target.value.replace(/\D/g, "").slice(0, 5) }))} />
            </Field>
          ))}
          <Field label="Coins (₹ total)" htmlFor="coins">
            <Input id="coins" inputMode="decimal" value={coins} placeholder="0" onChange={(e) => setCoins(e.target.value.replace(/[^\d.]/g, "").slice(0, 9))} />
          </Field>
        </div>
      </fieldset>
      <div className="flex items-baseline justify-between rounded-lg bg-surface-2 px-4 py-3">
        <span className="text-sm text-ink-2">Cash counted</span>
        <span className="num font-display text-2xl font-semibold" aria-live="polite">{formatINR(total)}</span>
      </div>
      {errors.counted && <p className="text-sm text-bad">{errors.counted}</p>}
      <Field label="Note" htmlFor="close-notes" hint="Optional: who handed over, anything unusual">
        <Textarea id="close-notes" name="notes" rows={2} maxLength={300} />
      </Field>
      <div className="flex justify-end"><Button variant="accent" disabled={pending}>{pending ? "Closing…" : "Close the day"}</Button></div>
    </form>
  );
}
