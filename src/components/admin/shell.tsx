"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Bell, Menu, Search, WifiOff, X, LogOut } from "lucide-react";
import { AdminNav } from "./nav";
import { ThemeToggle } from "@/components/theme";
import { ToastProvider } from "./toast";
import { OfflineSync } from "./offline-sync";
import type { Role } from "@/lib/rbac";
import { ROLE_LABEL } from "@/lib/rbac";

function useOnline() {
  return useSyncExternalStore(
    (cb) => { window.addEventListener("online", cb); window.addEventListener("offline", cb); return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); }; },
    () => navigator.onLine, () => true,
  );
}

export function AdminShell({ user, unread, logout, children }: { user: { name: string; role: Role }; unread: number; logout: () => Promise<void>; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const online = useOnline();
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
    // The API server (Render free plan) sleeps after 15 idle minutes and takes about a minute to wake. Nudge it as soon
    // as someone opens the console, and every 10 minutes while a tab is open, so searches and scans do not hang.
    const wake = () => { if (document.visibilityState === "visible") fetch("/api/health", { cache: "no-store" }).catch(() => {}); };
    wake();
    const t = setInterval(wake, 10 * 60 * 1000);
    return () => clearInterval(t);
  }, []);
  const brand = (
    <Link href="/admin" className="flex items-center gap-2.5 px-3">
      <span className="grid size-9 place-items-center rounded-xl bg-brand font-display text-sm font-bold text-brand-ink">BB</span>
      <span className="leading-tight"><span className="block font-display text-[15px] font-semibold">Bohre Brothers</span><span className="block text-[11px] text-ink-3">Agency console</span></span>
    </Link>
  );
  return (
    <ToastProvider>
    <OfflineSync />
    <div className="min-h-dvh lg:grid lg:grid-cols-[256px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 overflow-y-auto border-r border-line bg-surface py-5 lg:flex no-print">
        {brand}
        <div className="px-3"><AdminNav role={user.role} /></div>
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col gap-6 overflow-y-auto bg-surface py-5">
            <div className="flex items-center justify-between pr-3">{brand}<button onClick={() => setOpen(false)} className="rounded-lg p-2 hover:bg-surface-2" aria-label="Close menu"><X className="size-5" /></button></div>
            <div className="px-3"><AdminNav role={user.role} onNavigate={() => setOpen(false)} /></div>
          </div>
        </div>
      )}
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-bg/85 px-3 backdrop-blur-md sm:px-6 no-print">
          <button onClick={() => setOpen(true)} className="rounded-lg p-2 hover:bg-surface-2 lg:hidden" aria-label="Open menu"><Menu className="size-5" /></button>
          <form action="/admin/search" className="relative flex-1 max-w-md" role="search">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <input name="q" type="search" placeholder="Search customer, phone, chassis, invoice…" aria-label="Global search" className="field-input h-9 pl-9" />
          </form>
          <div className="ml-auto flex items-center gap-1">
            <Link href="/admin/notifications" className="relative grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label={`Notifications, ${unread} unread`}>
              <Bell className="size-4" />
              {unread > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-ink">{unread > 99 ? "99+" : unread}</span>}
            </Link>
            <ThemeToggle />
            <div className="ml-2 hidden text-right leading-tight sm:block">
              <p className="text-sm font-medium">{user.name}</p>
              <p className="text-[11px] text-ink-3">{ROLE_LABEL[user.role]}</p>
            </div>
            <form action={logout}><button className="grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label="Sign out" title="Sign out"><LogOut className="size-4" /></button></form>
          </div>
        </header>
        {!online && (
          <div className="flex items-center gap-2 bg-warn-soft px-4 py-2 text-sm text-warn" role="status"><WifiOff className="size-4" /> You are offline. Expense and income entries you add will be saved on this device and synced when you reconnect.</div>
        )}
        <main className="mx-auto max-w-[1400px] p-4 sm:p-6">{children}</main>
      </div>
    </div>
    </ToastProvider>
  );
}
