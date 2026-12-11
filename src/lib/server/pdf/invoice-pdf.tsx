import "server-only";
import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatINR } from "@/lib/core/money";
import type { InvoiceDoc } from "@/lib/invoice-doc";
import type { TemplateConfig } from "@/lib/invoice-template";
import { registerFonts } from "./fonts";

const m = (v: string) => formatINR(v, { symbol: false });
const GREY = "#5b625f";
const LINE = "#e5e2da";

function InvoicePdf({ doc, t }: { doc: InvoiceDoc; t: TemplateConfig }) {
  const bold = t.layout === "bold";
  const minimal = t.layout === "minimal";
  const s = StyleSheet.create({
    page: { fontFamily: t.font, fontSize: 8.6, color: "#1b1f1d", paddingBottom: 46 },
    header: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 30, paddingTop: bold ? 22 : 28, paddingBottom: bold ? 18 : 0, backgroundColor: bold ? t.primary : undefined, color: bold ? "#fff" : "#1b1f1d" },
    muted: { color: bold ? "#e8efe9" : GREY },
    h1: { fontSize: 12.5, fontWeight: 700 },
    title: { fontSize: 14, fontWeight: 700, color: bold ? "#fff" : t.primary, letterSpacing: 0.8 },
    bar: { marginHorizontal: 30, marginTop: 12, height: 3, backgroundColor: t.primary, borderRadius: 2 },
    section: { paddingHorizontal: 30, paddingTop: 14 },
    row: { flexDirection: "row" },
    th: { paddingVertical: 5, paddingHorizontal: 4, fontWeight: 600, color: minimal ? "#1b1f1d" : "#fff" },
    td: { paddingVertical: 5, paddingHorizontal: 4 },
    label: { fontSize: 7, fontWeight: 700, color: t.accent, letterSpacing: 0.8, textTransform: "uppercase" },
    footer: { position: "absolute", bottom: 0, left: 0, right: 0, paddingVertical: 8, backgroundColor: t.primary, color: "#fff", textAlign: "center", fontSize: 8 },
  });
  const cols = { n: 18, desc: 0, hsn: t.show.hsn ? 52 : 0, qty: 28, rate: 60, disc: t.show.discount ? 48 : 0, taxable: 62, gst: 34, amt: 66 };
  const taxLines = doc.lines.filter((l) => !["INSURANCE", "REGISTRATION"].includes(l.kind));
  const passLines = doc.lines.filter((l) => ["INSURANCE", "REGISTRATION"].includes(l.kind));
  const R = { textAlign: "right" as const };

  return (
    <Document title={`${t.title} ${doc.number}`} author={doc.agency.legalName} subject={`Invoice for ${doc.billTo.name}`}>
      <Page size="A4" style={s.page}>
        {doc.status !== "ISSUED" && (
          <Text fixed style={{ position: "absolute", top: 330, left: 90, fontSize: 90, fontWeight: 700, opacity: 0.07, transform: "rotate(-24deg)", color: doc.status === "CANCELLED" ? "#b42318" : t.primary }}>{doc.status}</Text>
        )}
        <View style={s.header}>
          <View style={{ flexDirection: "row", gap: 10, maxWidth: 330 }}>
            {t.show.logo && (t.logoDataUrl
              // eslint-disable-next-line jsx-a11y/alt-text
              ? <Image src={t.logoDataUrl} style={{ width: 44, height: 44, objectFit: "contain" }} />
              : <View style={{ width: 40, height: 40, borderRadius: 6, backgroundColor: bold ? "#ffffff33" : t.primary, justifyContent: "center", alignItems: "center" }}><Text style={{ color: "#fff", fontWeight: 700, fontSize: 11 }}>BB</Text></View>)}
            <View>
              <Text style={s.h1}>{doc.agency.legalName}</Text>
              {doc.agency.addressLines.map((l) => <Text key={l} style={s.muted}>{l}</Text>)}
              <Text style={s.muted}>Ph: +91 {doc.agency.phone}{doc.agency.email ? ` · ${doc.agency.email}` : ""}</Text>
              <Text style={{ fontWeight: 600, marginTop: 2 }}>GSTIN: {doc.agency.gstin}{doc.agency.pan ? `  ·  PAN: ${doc.agency.pan}` : ""}</Text>
            </View>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={s.title}>{t.title}</Text>
            <Text style={{ marginTop: 4 }}><Text style={s.muted}>No. </Text><Text style={{ fontWeight: 700 }}>{doc.number}</Text></Text>
            <Text><Text style={s.muted}>Date </Text>{doc.date}</Text>
            {doc.version > 1 && <Text style={[s.muted, { fontSize: 7 }]}>Revision {doc.version}</Text>}
            <Text style={[s.muted, { fontSize: 7 }]}>Original for recipient</Text>
          </View>
        </View>
        {!bold && !minimal && <View style={s.bar} />}

        <View style={[s.section, s.row, { justifyContent: "space-between" }]}>
          <View style={{ maxWidth: 280 }}>
            <Text style={s.label}>Bill to</Text>
            <Text style={{ fontSize: 10.5, fontWeight: 600, marginTop: 3 }}>{doc.billTo.name}</Text>
            <Text style={{ color: GREY }}>{doc.billTo.address || "—"}</Text>
            <Text style={{ color: GREY }}>Mobile: {doc.billTo.phone}</Text>
            {t.show.customerGstin && doc.billTo.gstin && <Text style={{ fontWeight: 600 }}>GSTIN: {doc.billTo.gstin}</Text>}
          </View>
          <View style={{ alignItems: "flex-end", color: GREY }}>
            <Text>Place of supply: <Text style={{ color: "#1b1f1d", fontWeight: 600 }}>{doc.placeOfSupply}</Text></Text>
            <Text>Tax type: {doc.interState ? "IGST (inter-state)" : "CGST + SGST (intra-state)"}</Text>
            <Text>Payment: <Text style={{ color: "#1b1f1d", fontWeight: 600 }}>{doc.paymentMode}</Text></Text>
            <Text>Prices {doc.pricesIncludeGst ? "include" : "exclude"} GST</Text>
          </View>
        </View>

        <View style={s.section}>
          <View style={[s.row, minimal ? { borderTopWidth: 1, borderBottomWidth: 1 } : { backgroundColor: t.primary }]} fixed>
            <Text style={[s.th, { width: cols.n }]}>#</Text>
            <Text style={[s.th, { flex: 1 }]}>Description</Text>
            {t.show.hsn && <Text style={[s.th, { width: cols.hsn }]}>HSN</Text>}
            <Text style={[s.th, R, { width: cols.qty }]}>Qty</Text>
            <Text style={[s.th, R, { width: cols.rate }]}>Rate</Text>
            {t.show.discount && <Text style={[s.th, R, { width: cols.disc }]}>Disc.</Text>}
            <Text style={[s.th, R, { width: cols.taxable }]}>Taxable</Text>
            <Text style={[s.th, R, { width: cols.gst }]}>GST</Text>
            <Text style={[s.th, R, { width: cols.amt }]}>Amount</Text>
          </View>
          {taxLines.map((l, i) => (
            <View key={i} style={[s.row, { borderBottomWidth: 0.6, borderColor: LINE }]} wrap={false}>
              <Text style={[s.td, { width: cols.n }]}>{i + 1}</Text>
              <View style={[s.td, { flex: 1 }]}>
                <Text style={{ fontWeight: 600 }}>{l.description}</Text>
                {t.show.vehicleDetails && l.details ? <Text style={{ color: GREY, fontSize: 7.4, marginTop: 1.5 }}>{l.details}</Text> : null}
              </View>
              {t.show.hsn && <Text style={[s.td, { width: cols.hsn }]}>{l.hsn ?? ""}</Text>}
              <Text style={[s.td, R, { width: cols.qty }]}>{Number(l.qty)}</Text>
              <Text style={[s.td, R, { width: cols.rate }]}>{m(l.rate)}</Text>
              {t.show.discount && <Text style={[s.td, R, { width: cols.disc }]}>{Number(l.discount) ? m(l.discount) : "—"}</Text>}
              <Text style={[s.td, R, { width: cols.taxable }]}>{m(l.taxable)}</Text>
              <Text style={[s.td, R, { width: cols.gst }]}>{Number(l.gstRate)}%</Text>
              <Text style={[s.td, R, { width: cols.amt, fontWeight: 600 }]}>{m(l.total)}</Text>
            </View>
          ))}
          {passLines.length > 0 && <Text style={{ marginTop: 8, marginBottom: 2, fontSize: 7, fontWeight: 700, color: GREY, letterSpacing: 0.6 }}>COLLECTED ON BEHALF OF INSURER / RTO (NOT TAXABLE)</Text>}
          {passLines.map((l, i) => (
            <View key={`p${i}`} style={[s.row, { borderBottomWidth: 0.6, borderColor: LINE }]} wrap={false}>
              <Text style={[s.td, { width: cols.n }]}>{taxLines.length + i + 1}</Text>
              <Text style={[s.td, { flex: 1 }]}>{l.description}</Text>
              <Text style={[s.td, R, { width: cols.amt, fontWeight: 600 }]}>{m(l.total)}</Text>
            </View>
          ))}
        </View>

        <View style={[s.section, s.row, { gap: 18 }]} wrap={false}>
          <View style={{ flex: 1.25 }}>
            {t.show.gstSummary && doc.gstSummary.length > 0 && (
              <View style={{ fontSize: 7.6 }}>
                <View style={[s.row, { borderBottomWidth: 0.6, borderColor: "#999", color: GREY, paddingBottom: 2 }]}>
                  <Text style={{ flex: 1 }}>HSN</Text><Text style={[R, { width: 34 }]}>Rate</Text><Text style={[R, { width: 62 }]}>Taxable</Text>
                  {doc.interState ? <Text style={[R, { width: 56 }]}>IGST</Text> : <><Text style={[R, { width: 50 }]}>CGST</Text><Text style={[R, { width: 50 }]}>SGST</Text></>}
                </View>
                {doc.gstSummary.map((g, i) => (
                  <View key={i} style={[s.row, { paddingVertical: 1.5 }]}>
                    <Text style={{ flex: 1 }}>{g.hsn}</Text><Text style={[R, { width: 34 }]}>{Number(g.rate)}%</Text><Text style={[R, { width: 62 }]}>{m(g.taxable)}</Text>
                    {doc.interState ? <Text style={[R, { width: 56 }]}>{m(g.igst)}</Text> : <><Text style={[R, { width: 50 }]}>{m(g.cgst)}</Text><Text style={[R, { width: 50 }]}>{m(g.sgst)}</Text></>}
                  </View>
                ))}
              </View>
            )}
            {t.show.amountInWords && <Text style={{ marginTop: 8 }}><Text style={{ color: GREY }}>Amount in words: </Text><Text style={{ fontWeight: 600 }}>{doc.amountInWords}</Text></Text>}
            {doc.emi && <Text style={{ marginTop: 6, padding: 5, borderWidth: 0.6, borderColor: LINE, borderRadius: 3, fontSize: 7.8 }}>In-house EMI: down payment Rs. {m(doc.emi.downPayment)}, {doc.emi.tenure} instalments of Rs. {m(doc.emi.emi)} at {doc.emi.rate}% p.a. ({doc.emi.method}), first due {doc.emi.firstDue}.</Text>}
          </View>
          <View style={{ flex: 1 }}>
            {[
              ["Taxable value", doc.totals.subtotal],
              ...(doc.interState ? [["IGST", doc.totals.igst]] : [["CGST", doc.totals.cgst], ["SGST", doc.totals.sgst]]),
              ...(Number(doc.totals.nonTaxable) > 0 ? [["Insurance & registration", doc.totals.nonTaxable]] : []),
              ...(Number(doc.totals.roundOff) !== 0 ? [["Round off", doc.totals.roundOff]] : []),
            ].map(([k, v]) => <View key={k} style={[s.row, { justifyContent: "space-between", paddingVertical: 1.5 }]}><Text style={{ color: GREY }}>{k}</Text><Text>{m(v)}</Text></View>)}
            <View style={[s.row, { justifyContent: "space-between", borderTopWidth: 1.6, borderColor: t.primary, marginTop: 3, paddingTop: 4 }]}>
              <Text style={{ fontSize: 11.5, fontWeight: 700, color: t.primary }}>Total</Text>
              <Text style={{ fontSize: 11.5, fontWeight: 700, color: t.primary }}>₹{m(doc.totals.total)}</Text>
            </View>
            <View style={[s.row, { justifyContent: "space-between", paddingVertical: 1.5 }]}><Text style={{ color: GREY }}>Received</Text><Text>{m(doc.totals.amountPaid)}</Text></View>
            <View style={[s.row, { justifyContent: "space-between", paddingVertical: 1.5 }]}><Text style={{ fontWeight: 600 }}>{doc.emi ? "Financed (EMI)" : "Balance due"}</Text><Text style={{ fontWeight: 600 }}>{m(doc.totals.balance)}</Text></View>
          </View>
        </View>

        <View style={[s.section, s.row, { gap: 18 }]} wrap={false}>
          <View style={{ flex: 1.25, color: "#4a504d", fontSize: 7.6 }}>
            {(t.show.bankDetails || t.show.upi) && <Text style={{ marginBottom: 4 }}><Text style={{ fontWeight: 600, color: "#1b1f1d" }}>Pay to: </Text>{t.show.bankDetails && doc.agency.bankName ? `${doc.agency.bankName} · A/c ${doc.agency.bankAccount} · IFSC ${doc.agency.bankIfsc}` : ""}{t.show.upi && doc.agency.upiId ? ` · UPI ${doc.agency.upiId}` : ""}</Text>}
            {t.show.warranty && t.warrantyText ? <Text style={{ marginBottom: 4 }}><Text style={{ fontWeight: 600, color: "#1b1f1d" }}>Warranty: </Text>{t.warrantyText}</Text> : null}
            {t.terms.length > 0 && <Text style={{ fontWeight: 600, color: "#1b1f1d" }}>Terms & conditions</Text>}
            {t.terms.map((x, i) => <Text key={i}>{i + 1}. {x}</Text>)}
            {doc.notes ? <Text style={{ marginTop: 4 }}><Text style={{ fontWeight: 600, color: "#1b1f1d" }}>Note: </Text>{doc.notes}</Text> : null}
          </View>
          {t.show.signature && (
            <View style={{ flex: 1, alignItems: "flex-end", justifyContent: "flex-end" }}>
              <Text style={{ fontWeight: 600 }}>{t.signatureLabel}</Text>
              <View style={{ width: 62, height: 62, borderRadius: 31, borderWidth: 1.4, borderStyle: "dashed", borderColor: t.primary, marginVertical: 8, justifyContent: "center", alignItems: "center", opacity: 0.6 }}><Text style={{ fontSize: 7, color: t.primary, fontWeight: 700 }}>STAMP</Text></View>
              <Text style={{ borderTopWidth: 0.6, borderColor: "#888", paddingTop: 2 }}>{t.stampText}</Text>
              <Text style={{ marginTop: 6, color: GREY, fontSize: 7.4 }}>Customer signature: ____________________</Text>
            </View>
          )}
        </View>
        {doc.status === "CANCELLED" && doc.cancelReason ? <Text style={{ textAlign: "center", color: "#b42318", marginTop: 8, fontWeight: 600 }}>Cancelled: {doc.cancelReason}</Text> : null}
        {t.footerNote ? <Text style={s.footer} fixed>{t.footerNote}</Text> : null}
        <Text fixed style={{ position: "absolute", bottom: 30, right: 30, fontSize: 7, color: GREY }} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
      </Page>
    </Document>
  );
}

export async function renderInvoicePdf(doc: InvoiceDoc, t: TemplateConfig): Promise<Buffer> {
  registerFonts();
  return renderToBuffer(<InvoicePdf doc={doc} t={t} />);
}
