import Link from "next/link";
import { Plus } from "lucide-react";
import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { formatINR } from "@/lib/core/money";
import { Badge, Card, PageHeader, Table, Td, Th, buttonClass } from "@/components/ui";
import { FormDialog, type FieldSpec } from "@/components/admin/form-dialog";
import { VehicleArt } from "@/components/vehicle-art";
import { saveModel } from "./actions";

export const metadata = { title: "Website catalogue" };

export default async function CataloguePage() {
  await requireUser("catalogue.manage");
  const models = await db.vehicleModel.findMany({ orderBy: { sortOrder: "asc" }, include: { variants: true, _count: { select: { units: { where: { status: "IN_STOCK" } } } } } });
  type M = (typeof models)[number];
  const fields = (m?: M): FieldSpec[] => [
    ...(m ? [{ name: "id", label: "", type: "hidden" as const, defaultValue: m.id }] : []),
    { name: "name", label: "Model name", required: true, defaultValue: m?.name }, { name: "slug", label: "URL slug", required: true, defaultValue: m?.slug, hint: "e.g. volta-pro" },
    { name: "brand", label: "Brand", defaultValue: m?.brand ?? "Bohre Select" },
    { name: "category", label: "Category", type: "select", defaultValue: m?.category ?? "SCOOTER", options: ["SCOOTER", "MOTORCYCLE", "LOW_SPEED", "CARGO", "THREE_WHEELER"].map((v) => ({ value: v, label: v.replace("_", " ").toLowerCase() })) },
    { name: "basePrice", label: "Ex-showroom price ₹ (incl. GST)", defaultValue: m?.basePrice.toFixed(0), inputMode: "decimal" },
    { name: "rangeKm", label: "Certified range (km)", defaultValue: m?.rangeKm.toString(), inputMode: "numeric" },
    { name: "topSpeedKmph", label: "Top speed (km/h)", defaultValue: m?.topSpeedKmph.toString(), inputMode: "numeric" },
    { name: "motorWatt", label: "Motor (W)", defaultValue: m?.motorWatt.toString(), inputMode: "numeric" },
    { name: "batteryKwh", label: "Battery (kWh)", defaultValue: m?.batteryKwh.toString() }, { name: "batteryType", label: "Battery chemistry", defaultValue: m?.batteryType ?? "LFP" },
    { name: "chargeHours", label: "Charge time (h)", defaultValue: m?.chargeHours.toString() },
    { name: "warrantyYears", label: "Vehicle warranty (yrs)", defaultValue: m?.warrantyYears.toString() ?? "3" }, { name: "batteryWarrantyYears", label: "Battery warranty (yrs)", defaultValue: m?.batteryWarrantyYears.toString() ?? "3" },
    { name: "hsnCode", label: "HSN", defaultValue: m?.hsnCode ?? "87116010" }, { name: "gstRate", label: "GST %", type: "select", defaultValue: m?.gstRate.toFixed(0) ?? "5", options: ["5", "12", "18", "28"].map((v) => ({ value: v, label: `${v}%` })) },
    { name: "sortOrder", label: "Display order", defaultValue: m?.sortOrder.toString() ?? "10", inputMode: "numeric" },
    { name: "taglineEn", label: "Tagline (English)", full: true, defaultValue: m?.taglineEn }, { name: "taglineHi", label: "Tagline (हिंदी)", full: true, defaultValue: m?.taglineHi },
    { name: "descriptionEn", label: "Description (English)", type: "textarea", defaultValue: m?.descriptionEn }, { name: "descriptionHi", label: "Description (हिंदी)", type: "textarea", defaultValue: m?.descriptionHi },
    { name: "colors", label: "Colours (one per line, Name: #RRGGBB)", type: "textarea", defaultValue: m ? (m.colors as { name: string; hex: string }[]).map((c) => `${c.name}: ${c.hex}`).join("\n") : "Pearl White: #f4f4f0" },
    { name: "registrationRequired", label: "Needs RTO registration (not a low-speed model)", type: "checkbox", defaultValue: m?.registrationRequired ?? true, full: true },
    { name: "published", label: "Show on website", type: "checkbox", defaultValue: m?.published ?? true }, { name: "featured", label: "Featured on home page", type: "checkbox", defaultValue: m?.featured ?? false },
  ];
  return (
    <>
      <PageHeader title="Website catalogue" description="What the public site shows. Changes go live immediately on both English and Hindi pages."
        actions={<FormDialog title="Add model" trigger="Add model" triggerIcon={<Plus className="size-4" />} triggerClassName={buttonClass("accent")} fields={fields()} action={saveModel} />} />
      <Card>
        <Table>
          <thead><tr><Th>Model</Th><Th align="right">Price</Th><Th align="right">Range</Th><Th align="right">Battery</Th><Th>Variants</Th><Th align="right">In stock</Th><Th>Website</Th><Th /></tr></thead>
          <tbody>{models.map((m) => {
            const colors = m.colors as { name: string; hex: string }[];
            return (
              <tr key={m.id}>
                <Td><div className="flex items-center gap-3"><div className="w-20"><VehicleArt kind={m.category as never} color={colors[0]?.hex ?? "#0b4f3c"} /></div><div><span className="font-medium">{m.name}</span><span className="block text-xs text-ink-3">{m.category.replace("_", " ").toLowerCase()} · {colors.length} colours</span></div></div></Td>
                <Td align="right" className="num">{formatINR(m.basePrice)}</Td>
                <Td align="right">{m.rangeKm} km</Td>
                <Td align="right">{m.batteryKwh.toString()} kWh</Td>
                <Td className="text-xs text-ink-2">{m.variants.map((v) => `${v.name} ${formatINR(v.price)}`).join(" · ") || "—"}</Td>
                <Td align="right">{m._count.units}</Td>
                <Td>{m.published ? <Link href={`/en/models/${m.slug}`} className="hover:underline"><Badge tone="good">live</Badge></Link> : <Badge>hidden</Badge>}{m.featured && <Badge tone="info" className="ml-1">featured</Badge>}</Td>
                <Td><FormDialog title={`Edit ${m.name}`} trigger="Edit" triggerVariant="ghost" fields={fields(m)} action={saveModel} /></Td>
              </tr>
            );
          })}</tbody>
        </Table>
      </Card>
    </>
  );
}
