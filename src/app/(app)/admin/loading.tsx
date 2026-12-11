/** Shown instantly while an admin page loads on the server, so a tap on the menu responds at once. */
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="animate-pulse">
      <span className="sr-only">Loading…</span>
      <div className="mb-6 space-y-2">
        <div className="h-3 w-24 rounded bg-surface-2" />
        <div className="h-7 w-56 rounded bg-surface-2" />
        <div className="h-4 w-80 max-w-full rounded bg-surface-2" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-24 rounded-xl border border-line bg-surface-2" />)}
      </div>
      <div className="mt-6 space-y-2 rounded-xl border border-line p-4">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-5 rounded bg-surface-2" />)}
      </div>
    </div>
  );
}
