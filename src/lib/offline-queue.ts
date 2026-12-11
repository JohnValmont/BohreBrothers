// Offline-tolerant entry: when the network is down, income/expense entries are kept in localStorage
// with a client-generated idempotency key and replayed when the browser comes back online.
export type QueuedTxn = Record<string, string> & { clientRef: string };
const KEY = "bb.offline.transactions";

export const readQueue = (): QueuedTxn[] => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; }
};
export const writeQueue = (q: QueuedTxn[]) => localStorage.setItem(KEY, JSON.stringify(q));
export const enqueue = (t: QueuedTxn) => { writeQueue([...readQueue(), t]); window.dispatchEvent(new Event("bb-queue")); };

export async function flushQueue(): Promise<{ synced: number; failed: number }> {
  const q = readQueue();
  if (!q.length || !navigator.onLine) return { synced: 0, failed: 0 };
  const res = await fetch("/api/offline/transactions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: q }) });
  if (!res.ok) return { synced: 0, failed: q.length };
  const { results } = (await res.json()) as { results: { clientRef: string; ok: boolean }[] };
  const done = new Set(results.filter((r) => r.ok).map((r) => r.clientRef));
  writeQueue(q.filter((t) => !done.has(t.clientRef)));
  window.dispatchEvent(new Event("bb-queue"));
  return { synced: done.size, failed: q.length - done.size };
}
