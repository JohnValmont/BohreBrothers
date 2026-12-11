import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/noto-sans-devanagari";
import "../../globals.css";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDict, isLocale, LOCALES } from "@/lib/i18n/dict";
import { getAgency } from "@/lib/server/queries/public";
import { buttonClass } from "@/components/ui";
import { db } from "@/lib/server/db";
import { MessageCircle, Phone } from "lucide-react";

export const revalidate = 300;
// Prerender both languages when the database is reachable at build time. Docker image builds have no
// database, so the pages are then rendered on first request and cached for `revalidate` seconds.
export async function generateStaticParams() {
  try {
    await db.$queryRaw`SELECT 1`;
    return LOCALES.map((lang) => ({ lang }));
  } catch {
    return [];
  }
}

export const viewport: Viewport = { themeColor: "#0b4f3c" };

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const base = process.env.APP_URL ?? process.env.RENDER_EXTERNAL_URL ?? "http://localhost:3000";
  const hi = lang === "hi";
  return {
    metadataBase: new URL(base),
    title: { default: hi ? "बोहरे ब्रदर्स इलेक्ट्रिक व्हीकल्स — इलेक्ट्रिक स्कूटर, EMI और सर्विस" : "Bohre Brothers Electric Vehicles — Electric scooters, EMI & service", template: "%s · Bohre Brothers EV" },
    description: hi ? "इलेक्ट्रिक स्कूटर और EV की बिक्री, आसान इन-हाउस EMI, रजिस्ट्रेशन, बीमा और बैटरी सर्विस।" : "Electric scooters and EVs with easy in-house EMI, registration, insurance and battery service under one roof.",
    alternates: { canonical: `/${lang}`, languages: { en: "/en", hi: "/hi", "x-default": "/en" } },
    openGraph: { type: "website", locale: hi ? "hi_IN" : "en_IN", siteName: "Bohre Brothers Electric Vehicles" },
    manifest: "/manifest.webmanifest",
    icons: { icon: "/icon.svg", apple: "/icon-192.png" },
  };
}

export default async function SiteLayout({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDict(lang);
  const agency = await getAgency();
  const wa = agency?.whatsapp ?? agency?.phone ?? "";
  const other = lang === "en" ? "hi" : "en";
  return (
    <html lang={lang === "hi" ? "hi-IN" : "en-IN"}>
      <body className="min-h-dvh">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2">Skip to content</a>
        <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <Link href={`/${lang}`} className="flex items-center gap-2.5" aria-label="Bohre Brothers EV home">
              <span className="grid size-9 place-items-center rounded-xl bg-brand font-display text-sm font-bold text-brand-ink">BB</span>
              <span className="leading-tight">
                <span className="block font-display text-[15px] font-semibold">Bohre Brothers</span>
                <span className="block text-[11px] text-ink-3">Electric Vehicles</span>
              </span>
            </Link>
            <nav className="hidden items-center gap-6 text-sm text-ink-2 md:flex" aria-label="Main">
              <a href={`/${lang}#models`} className="hover:text-ink">{t.nav.models}</a>
              <a href={`/${lang}#emi`} className="hover:text-ink">{t.nav.emi}</a>
              <a href={`/${lang}#savings`} className="hover:text-ink">{t.nav.savings}</a>
              <a href={`/${lang}#visit`} className="hover:text-ink">{t.nav.visit}</a>
            </nav>
            <div className="flex items-center gap-2">
              <Link href={`/${other}`} hrefLang={other} className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-ink-2 hover:bg-surface-2" lang={other}>
                {other === "hi" ? "हिंदी" : "English"}
              </Link>
              <a href={`/${lang}#ride`} className={buttonClass("accent", "sm", "hidden sm:inline-flex")}>{t.nav.testRide}</a>
            </div>
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="mt-24 border-t border-line bg-surface">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm text-ink-2 sm:grid-cols-3 sm:px-6">
            <div>
              <p className="font-display text-base font-semibold text-ink">{agency?.legalName ?? "Bohre Brothers Electric Vehicles"}</p>
              <p className="mt-2">{agency?.addressLine1}{agency?.addressLine2 ? `, ${agency.addressLine2}` : ""}<br />{agency?.city} {agency?.pincode}, {agency?.stateName}</p>
            </div>
            <div>
              <p>{t.visit.hours}</p>
              {agency?.phone && <p className="mt-2"><a className="hover:text-ink" href={`tel:+91${agency.phone}`}>+91 {agency.phone}</a></p>}
              {agency?.email && <p><a className="hover:text-ink" href={`mailto:${agency.email}`}>{agency.email}</a></p>}
            </div>
            <div className="sm:text-right">
              {agency?.gstin && <p>{t.footer.gst}: <span className="font-mono">{agency.gstin}</span></p>}
              <p className="mt-2">© {new Date().getFullYear()} Bohre Brothers. {t.footer.rights}</p>
              <p className="mt-2"><Link href="/login" className="underline-offset-4 hover:underline">{t.nav.staff}</Link></p>
            </div>
          </div>
        </footer>
        {wa && (
          <div className="fixed bottom-4 right-4 z-40 flex flex-col gap-2">
            <a href={`https://wa.me/91${wa}?text=${encodeURIComponent(t.whatsappMsg)}`} target="_blank" rel="noopener noreferrer"
              className="grid size-14 place-items-center rounded-full bg-[#1f9d55] text-white shadow-lg transition hover:scale-105" aria-label={t.visit.whatsapp}>
              <MessageCircle className="size-7" aria-hidden />
            </a>
            <a href={`tel:+91${agency?.phone}`} className="grid size-14 place-items-center rounded-full bg-brand text-brand-ink shadow-lg sm:hidden" aria-label={t.visit.call}>
              <Phone className="size-6" aria-hidden />
            </a>
          </div>
        )}
      </body>
    </html>
  );
}
