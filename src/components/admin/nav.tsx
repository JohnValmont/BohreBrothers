"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, Wallet, Bike, Users, ReceiptIndianRupee, CalendarClock, PhoneCall, Wrench, Truck, FileCheck2, FileText,
  UserCog, Settings, ScrollText, DatabaseBackup, ScanLine, Store, ClipboardList, Landmark, LockKeyhole,
} from "lucide-react";
import { can, type Permission, type Role } from "@/lib/rbac";
import { cn } from "@/lib/utils";

const groups: { title: string; items: { href: string; label: string; icon: React.ElementType; perm: Permission }[] }[] = [
  { title: "Overview", items: [
    { href: "/admin", label: "Dashboard", icon: LayoutDashboard, perm: "dashboard.view" },
  ] },
  { title: "Sell", items: [
    { href: "/admin/billing", label: "Billing", icon: ReceiptIndianRupee, perm: "billing.view" },
    { href: "/admin/scan", label: "Scan & OCR", icon: ScanLine, perm: "billing.create" },
    { href: "/admin/quotations", label: "Quotations", icon: ClipboardList, perm: "quotations.manage" },
    { href: "/admin/leads", label: "Leads & follow-ups", icon: PhoneCall, perm: "leads.manage" },
    { href: "/admin/customers", label: "Customers", icon: Users, perm: "customers.view" },
  ] },
  { title: "Money", items: [
    { href: "/admin/emi", label: "EMI & collections", icon: CalendarClock, perm: "emi.view" },
    { href: "/admin/money", label: "Owner's money", icon: Landmark, perm: "money.view" },
    { href: "/admin/finance", label: "Income & expenses", icon: Wallet, perm: "finance.view" },
    { href: "/admin/money/close", label: "Day close", icon: LockKeyhole, perm: "cash.close" },
  ] },
  { title: "Operate", items: [
    { href: "/admin/inventory", label: "Inventory", icon: Bike, perm: "inventory.view" },
    { href: "/admin/paperwork", label: "RTO, insurance, subsidy", icon: FileCheck2, perm: "customers.view" },
    { href: "/admin/service", label: "Service & battery", icon: Wrench, perm: "service.manage" },
    { href: "/admin/suppliers", label: "Suppliers & purchases", icon: Truck, perm: "suppliers.manage" },
    { href: "/admin/catalogue", label: "Website catalogue", icon: Store, perm: "catalogue.manage" },
    { href: "/admin/documents", label: "Document vault", icon: FileText, perm: "customers.view" },
  ] },
  { title: "Admin", items: [
    { href: "/admin/staff", label: "Staff & attendance", icon: UserCog, perm: "attendance.self" },
    { href: "/admin/settings", label: "Settings & bill templates", icon: Settings, perm: "templates.manage" },
    { href: "/admin/audit", label: "Audit log", icon: ScrollText, perm: "audit.view" },
    { href: "/admin/backup", label: "Backup & import", icon: DatabaseBackup, perm: "backup.manage" },
  ] },
];

const ALL_HREFS = groups.flatMap((g) => g.items.map((i) => i.href));

export function AdminNav({ role, onNavigate }: { role: Role; onNavigate?: () => void }) {
  const path = usePathname();
  const router = useRouter();
  // The menu links already prefetch each page's loading screen. Once the pointer rests on a link, a finger touches it
  // or the keyboard focuses it, fetch the whole page too, so the click usually has nothing left to wait for.
  const warm = (href: string) => () => router.prefetch(href, { kind: "full" });
  return (
    <nav aria-label="Admin" className="space-y-5">
      {groups.map((g) => {
        const items = g.items.filter((i) => can(role, i.perm));
        if (!items.length) return null;
        return (
          <div key={g.title}>
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-3">{g.title}</p>
            <ul className="space-y-0.5">
              {items.map(({ href, label, icon: Icon }) => {
                // The most specific item wins: on /admin/money/close only "Day close" is highlighted.
                const active = href === "/admin" ? path === "/admin" : path.startsWith(href) && !ALL_HREFS.some((h) => h.length > href.length && h.startsWith(href) && path.startsWith(h));
                return (
                  <li key={href}>
                    <Link href={href} onClick={onNavigate} onMouseEnter={warm(href)} onTouchStart={warm(href)} onFocus={warm(href)} aria-current={active ? "page" : undefined}
                      className={cn("flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition", active ? "bg-brand text-brand-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink")}>
                      <Icon className="size-4 shrink-0" aria-hidden />{label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
