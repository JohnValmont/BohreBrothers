import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDict, isLocale } from "@/lib/i18n/dict";
import { colorsOf, getPublishedModels } from "@/lib/server/queries/public";
import { ModelGallery } from "@/components/site/model-gallery";
import { EnquiryForm } from "@/components/site/enquiry-form";
import { EmiCalculator } from "@/components/site/emi-calculator";
import { formatINR } from "@/lib/core/money";

export const revalidate = 300;

export async function generateStaticParams() {
  try {
    const models = await getPublishedModels();
    return ["en", "hi"].flatMap((lang) => models.map((m) => ({ lang, slug: m.slug })));
  } catch {
    return []; // DB not reachable at build time: pages render on demand
  }
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string; slug: string }> }): Promise<Metadata> {
  const { lang, slug } = await params;
  const m = (await getPublishedModels()).find((x) => x.slug === slug);
  if (!m) return {};
  return {
    title: `${m.name} — ${formatINR(m.basePrice, { decimals: 0 })}`,
    description: `${m.name}: ${m.rangeKm} km range, ${m.topSpeedKmph} km/h, ${m.batteryKwh} kWh ${m.batteryType}. ${lang === "hi" ? m.taglineHi : m.taglineEn}`,
    alternates: { canonical: `/${lang}/models/${slug}`, languages: { en: `/en/models/${slug}`, hi: `/hi/models/${slug}` } },
  };
}

export default async function ModelPage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const { lang, slug } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDict(lang);
  const models = await getPublishedModels();
  const m = models.find((x) => x.slug === slug);
  if (!m) notFound();
  const c = t.catalogue;
  const specs: [string, string][] = [
    [c.range, `${m.rangeKm} km (${c.certified})`],
    [c.top, `${m.topSpeedKmph} km/h`],
    [c.battery, `${m.batteryKwh} kWh ${m.batteryType}`],
    [c.motor, `${m.motorWatt.toLocaleString("en-IN")} W`],
    [c.charge, `${m.chargeHours} ${c.hours}`],
    [c.warranty, `${m.warrantyYears} ${c.years}`],
    [c.batteryWarranty, `${m.batteryWarrantyYears} ${c.years}`],
  ];
  const productLd = {
    "@context": "https://schema.org", "@type": "Product", name: m.name, brand: { "@type": "Brand", name: m.brand },
    description: lang === "hi" ? m.descriptionHi : m.descriptionEn,
    offers: { "@type": "Offer", priceCurrency: "INR", price: m.basePrice.toFixed(0), availability: "https://schema.org/InStock" },
  };
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productLd).replace(/</g, "\\u003c") }} />
      <Link href={`/${lang}#models`} className="inline-block py-1.5 text-sm text-ink-2 hover:text-ink">← {c.back}</Link>
      <div className="mt-6 grid gap-10 lg:grid-cols-[1.2fr_1fr]">
        <ModelGallery name={m.name} kind={m.category} colors={colorsOf(m)} photos={(Array.isArray(m.gallery) ? m.gallery : []) as { url: string; alt?: string }[]} label={c.colours} />
        <div>
          <p className="text-xs uppercase tracking-wider text-ink-3">{m.brand}</p>
          <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">{m.name}</h1>
          <p className="mt-3 text-lg text-ink-2">{lang === "hi" ? m.taglineHi : m.taglineEn}</p>
          <p className="num mt-6 font-display text-4xl font-semibold">{formatINR(m.basePrice, { decimals: 0 })}</p>
          <p className="text-sm text-ink-3">{t.catalogue.lead}</p>
          {!m.registrationRequired && <p className="mt-3 inline-block rounded-full bg-charge px-3 py-1 text-xs font-semibold">{c.noReg}</p>}
          <dl className="mt-6 divide-y divide-line rounded-2xl border border-line bg-surface">
            {specs.map(([k, v]) => (
              <div key={k} className="flex justify-between px-4 py-3 text-sm"><dt className="text-ink-2">{k}</dt><dd className="num font-medium">{v}</dd></div>
            ))}
          </dl>
          {m.variants.length > 0 && (
            <div className="mt-6">
              <h2 className="font-display font-semibold">{c.variants}</h2>
              <ul className="mt-2 space-y-2">
                {m.variants.map((v) => (
                  <li key={v.id} className="flex justify-between rounded-xl border border-line bg-surface px-4 py-3 text-sm">
                    <span>{v.name} · {v.batteryKwh.toString()} kWh · {v.rangeKm} km</span><span className="num font-semibold">{formatINR(v.price, { decimals: 0 })}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
      <p className="mt-10 max-w-3xl leading-relaxed text-ink-2">{lang === "hi" ? m.descriptionHi : m.descriptionEn}</p>
      <section className="mt-12" aria-labelledby="emi-h"><h2 id="emi-h" className="mb-4 font-display text-2xl font-semibold">{t.emi.title}</h2>
        <EmiCalculator t={t.emi} models={[{ name: m.name, price: m.basePrice.toFixed(0) }, ...m.variants.map((v) => ({ name: `${m.name} ${v.name}`, price: v.price.toFixed(0) }))]} />
      </section>
      <section id="ride" className="mt-12 rounded-[32px] border border-line bg-surface p-6 sm:p-10">
        <h2 className="mb-6 font-display text-2xl font-semibold">{c.enquire}</h2>
        <EnquiryForm t={t.form} locale={lang} models={models.map((x) => ({ id: x.id, name: x.name }))} defaultModel={m.id} />
      </section>
    </div>
  );
}
