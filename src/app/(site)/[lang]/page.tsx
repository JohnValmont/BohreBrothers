import { notFound } from "next/navigation";
import { BadgeCheck, FileCheck2, Wallet, Wrench } from "lucide-react";
import { getDict, isLocale } from "@/lib/i18n/dict";
import { colorsOf, getAgency, getPublishedModels } from "@/lib/server/queries/public";
import { ModelCard } from "@/components/site/model-card";
import { EmiCalculator } from "@/components/site/emi-calculator";
import { Savings } from "@/components/site/savings";
import { EnquiryForm } from "@/components/site/enquiry-form";
import { VehicleArt } from "@/components/vehicle-art";
import { buttonClass } from "@/components/ui";
import { formatINR } from "@/lib/core/money";
import { buildSchedule } from "@/lib/core/emi";

export const revalidate = 300;

export default async function Home({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDict(lang);
  const [models, agency] = await Promise.all([getPublishedModels(), getAgency()]);
  const hero = models.find((m) => m.featured) ?? models[0];
  const cheapest = models.reduce<(typeof models)[number] | undefined>((a, m) => (!a || m.basePrice.lt(a.basePrice) ? m : a), undefined);
  const lowestEmi = cheapest
    ? buildSchedule({ principal: cheapest.basePrice.times(0.75).toFixed(0), annualRate: "11.5", tenureMonths: 24, method: "FLAT", firstDueDate: new Date(Date.UTC(2030, 0, 5)) }).emi
    : null;
  const heroColors = hero ? colorsOf(hero) : [];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "AutoDealer",
    name: agency?.legalName ?? "Bohre Brothers Electric Vehicles",
    telephone: agency?.phone ? `+91${agency.phone}` : undefined,
    email: agency?.email ?? undefined,
    address: agency ? { "@type": "PostalAddress", streetAddress: agency.addressLine1, addressLocality: agency.city, postalCode: agency.pincode, addressRegion: agency.stateName, addressCountry: "IN" } : undefined,
    geo: agency?.latitude ? { "@type": "GeoCoordinates", latitude: agency.latitude.toString(), longitude: agency.longitude?.toString() } : undefined,
    openingHours: ["Mo-Sa 10:00-20:00", "Su 11:00-17:00"],
    makesOffer: models.map((m) => ({ "@type": "Offer", priceCurrency: "INR", price: m.basePrice.toFixed(0), itemOffered: { "@type": "Product", name: m.name, brand: m.brand } })),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      {/* HERO */}
      <section className="relative overflow-hidden">
        <div className="grain absolute inset-0 opacity-60" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-2">
              <span className="size-2 rounded-full bg-charge ring-4 ring-charge/30" aria-hidden />{t.hero.eyebrow}
            </p>
            <h1 className="mt-5 font-display text-[44px] font-semibold leading-[0.98] tracking-tight sm:text-6xl lg:text-[72px]">
              {t.hero.title1}<br /><span className="text-brand">{t.hero.title2}</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-ink-2">{t.hero.lead}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#models" className={buttonClass("primary", "lg")}>{t.hero.ctaModels}</a>
              <a href="#ride" className={buttonClass("secondary", "lg")}>{t.hero.ctaRide}</a>
            </div>
            <dl className="mt-10 grid max-w-lg grid-cols-3 divide-x divide-line rounded-2xl border border-line bg-surface">
              <div className="p-4"><dt className="text-xs text-ink-3">{t.hero.stat1}</dt><dd className="num mt-1 font-display text-xl font-semibold">{cheapest ? formatINR(cheapest.basePrice, { decimals: 0 }) : "—"}</dd></div>
              <div className="p-4"><dt className="text-xs text-ink-3">{t.hero.stat2}</dt><dd className="num mt-1 font-display text-xl font-semibold">≈ ₹0.25</dd></div>
              <div className="p-4"><dt className="text-xs text-ink-3">{t.hero.stat3}</dt><dd className="num mt-1 font-display text-xl font-semibold">{lowestEmi ? formatINR(lowestEmi, { decimals: 0 }) : "—"}<span className="text-xs font-normal text-ink-3">/mo</span></dd></div>
            </dl>
          </div>
          <div className="relative">
            <div className="absolute inset-x-6 bottom-6 top-10 rounded-[40px] bg-brand-soft" aria-hidden />
            <div className="absolute right-10 top-4 size-24 rounded-full bg-charge blur-2xl opacity-70" aria-hidden />
            {hero && <VehicleArt color={heroColors[0]?.hex} kind={hero.category} className="relative w-full drop-shadow-2xl" title={hero.name} />}
            {hero && (
              <div className="absolute -bottom-2 left-2 rounded-2xl border border-line bg-surface px-4 py-3 shadow-lg sm:left-8">
                <p className="text-xs text-ink-3">{hero.name}</p>
                <p className="num font-display text-lg font-semibold">{hero.rangeKm} km · {hero.batteryKwh.toString()} kWh</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* MODELS */}
      <section id="models" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
        <div className="mb-8 max-w-2xl">
          <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">{t.catalogue.title}</h2>
          <p className="mt-2 text-ink-2">{t.catalogue.lead}</p>
        </div>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {models.map((m) => (
            <ModelCard key={m.id} lang={lang} t={t.catalogue} m={{
              slug: m.slug, name: m.name, brand: m.brand, category: m.category, tagline: lang === "hi" ? m.taglineHi : m.taglineEn,
              price: m.basePrice.toFixed(0), rangeKm: m.rangeKm, topSpeedKmph: m.topSpeedKmph, batteryKwh: m.batteryKwh.toString(),
              chargeHours: m.chargeHours.toString(), registrationRequired: m.registrationRequired, colors: colorsOf(m),
              photo: Array.isArray(m.gallery) ? (m.gallery as { url: string }[])[0]?.url ?? null : null,
            }} />
          ))}
        </div>
      </section>

      {/* WHY US */}
      <section className="bg-surface py-16">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">{t.story.title}</h2>
            <p className="mt-4 text-ink-2 leading-relaxed">{t.story.body}</p>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2">
            {[
              { i: BadgeCheck, h: t.story.p1, b: t.story.p1b },
              { i: Wallet, h: t.story.p2, b: t.story.p2b },
              { i: FileCheck2, h: t.story.p3, b: t.story.p3b },
              { i: Wrench, h: t.story.p4, b: t.story.p4b },
            ].map(({ i: Icon, h, b }) => (
              <li key={h} className="rounded-2xl border border-line bg-bg p-5">
                <Icon className="size-6 text-accent" aria-hidden />
                <p className="mt-3 font-display font-semibold">{h}</p>
                <p className="mt-1 text-sm text-ink-2">{b}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* SAVINGS + EMI */}
      <section id="savings" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
        <div className="mb-8 max-w-2xl">
          <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">{t.savings.title}</h2>
          <p className="mt-2 text-ink-2">{t.savings.lead}</p>
        </div>
        <Savings t={t.savings} />
      </section>
      <section id="emi" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-8 sm:px-6">
        <div className="mb-8 max-w-2xl">
          <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">{t.emi.title}</h2>
          <p className="mt-2 text-ink-2">{t.emi.lead}</p>
        </div>
        <EmiCalculator t={t.emi} models={models.map((m) => ({ name: m.name, price: m.basePrice.toFixed(0) }))} />
      </section>

      {/* TEST RIDE */}
      <section id="ride" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
        <div className="grid gap-10 rounded-[32px] border border-line bg-surface p-6 sm:p-10 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-tight">{t.form.title}</h2>
            <p className="mt-3 text-ink-2">{t.form.lead}</p>
          </div>
          <EnquiryForm t={t.form} locale={lang} models={models.map((m) => ({ id: m.id, name: m.name }))} />
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <h2 className="font-display text-3xl font-semibold tracking-tight">{t.faq.title}</h2>
        <div className="mt-6 divide-y divide-line rounded-2xl border border-line bg-surface">
          {t.faq.items.map(([q, a]) => (
            <details key={q} className="group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {q}<span className="text-xl text-ink-3 transition group-open:rotate-45" aria-hidden>+</span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-ink-2">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* VISIT */}
      <section id="visit" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
        <div className="grid overflow-hidden rounded-[32px] border border-line bg-surface lg:grid-cols-2">
          <div className="p-6 sm:p-10">
            <h2 className="font-display text-3xl font-semibold tracking-tight">{t.visit.title}</h2>
            <address className="mt-4 not-italic text-ink-2">
              {agency?.legalName}<br />{agency?.addressLine1}{agency?.addressLine2 ? `, ${agency.addressLine2}` : ""}<br />{agency?.city} – {agency?.pincode}, {agency?.stateName}
            </address>
            <p className="mt-3 text-sm text-ink-2">{t.visit.hours}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              {agency?.phone && <a href={`tel:+91${agency.phone}`} className={buttonClass("primary")}>{t.visit.call} +91 {agency.phone}</a>}
              {agency?.latitude && <a href={`https://www.google.com/maps/dir/?api=1&destination=${agency.latitude},${agency.longitude}`} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}>{t.visit.directions}</a>}
            </div>
          </div>
          {agency?.mapEmbedUrl ? (
            <iframe title="Map" src={agency.mapEmbedUrl} className="min-h-72 w-full border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
          ) : <div className="min-h-72 bg-surface-2 grain" />}
        </div>
      </section>
    </>
  );
}
