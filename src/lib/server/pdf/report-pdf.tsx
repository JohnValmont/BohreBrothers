import "server-only";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { registerFonts } from "./fonts";

const BRAND = "#0b4f3c";
const GREY = "#5b625f";
const s = StyleSheet.create({
  page: { fontFamily: "Inter", fontSize: 8.5, padding: 30, paddingBottom: 40, color: "#1b1f1d" },
  head: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 2, borderColor: BRAND, paddingBottom: 8, marginBottom: 12 },
  th: { fontWeight: 600, color: "#fff", paddingVertical: 4, paddingHorizontal: 4 },
  td: { paddingVertical: 3.5, paddingHorizontal: 4 },
});

export type Col = { key: string; label: string; width?: number; flex?: number; align?: "right" };

function Header({ agency, title, subtitle }: { agency: string; title: string; subtitle?: string }) {
  return (
    <View style={s.head} fixed>
      <View><Text style={{ fontSize: 13, fontWeight: 700, color: BRAND }}>{title}</Text>{subtitle && <Text style={{ color: GREY, marginTop: 2 }}>{subtitle}</Text>}</View>
      <View style={{ alignItems: "flex-end" }}><Text style={{ fontWeight: 600 }}>{agency}</Text><Text style={{ color: GREY }}>Generated {new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</Text></View>
    </View>
  );
}

export async function renderTablePdf(o: { agency: string; title: string; subtitle?: string; summary?: [string, string][]; columns: Col[]; rows: Record<string, string>[]; landscape?: boolean; dense?: boolean }) {
  registerFonts();
  return renderToBuffer(
    <Document title={o.title}>
      <Page size="A4" orientation={o.landscape ? "landscape" : "portrait"} style={[s.page, o.dense ? { fontSize: 7, padding: 24 } : {}]}>
        <Header agency={o.agency} title={o.title} subtitle={o.subtitle} />
        {o.summary && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            {o.summary.map(([k, v]) => <View key={k} style={{ borderWidth: 0.6, borderColor: "#ddd6c8", borderRadius: 4, padding: 6, minWidth: 110 }}><Text style={{ color: GREY, fontSize: 7.5 }}>{k}</Text><Text style={{ fontSize: 11, fontWeight: 700, marginTop: 2 }}>{v}</Text></View>)}
          </View>
        )}
        <View style={{ flexDirection: "row", backgroundColor: BRAND }} fixed>
          {o.columns.map((c) => <Text key={c.key} style={[s.th, c.width ? { width: c.width } : { flex: c.flex ?? 1 }, c.align === "right" ? { textAlign: "right" } : {}]}>{c.label}</Text>)}
        </View>
        {o.rows.map((r, i) => (
          <View key={i} style={{ flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#e5e2da", backgroundColor: i % 2 ? "#faf8f3" : "#fff" }} wrap={false}>
            {o.columns.map((c) => <Text key={c.key} style={[s.td, c.width ? { width: c.width } : { flex: c.flex ?? 1 }, c.align === "right" ? { textAlign: "right" } : {}]}>{r[c.key] ?? ""}</Text>)}
          </View>
        ))}
        {!o.rows.length && <Text style={{ padding: 10, color: GREY }}>No records for this selection.</Text>}
        <Text fixed style={{ position: "absolute", bottom: 18, right: 30, fontSize: 7, color: GREY }} render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
      </Page>
    </Document>,
  );
}

export type ReceiptData = {
  agency: { legalName: string; address: string; gstin: string; phone: string };
  receiptNo: string; date: string; customer: string; phone: string; amount: string; amountWords: string; mode: string; reference?: string | null;
  against: string; allocations: { label: string; lateFee: string; interest: string; principal: string }[]; balanceAfter?: string; receivedBy?: string | null; notes?: string | null;
};

export async function renderReceiptPdf(r: ReceiptData) {
  registerFonts();
  return renderToBuffer(
    <Document title={`Receipt ${r.receiptNo}`}>
      <Page size="A5" orientation="landscape" style={[s.page, { fontSize: 9 }]}>
        <View style={s.head}>
          <View><Text style={{ fontSize: 12, fontWeight: 700 }}>{r.agency.legalName}</Text><Text style={{ color: GREY }}>{r.agency.address}</Text><Text style={{ color: GREY }}>GSTIN {r.agency.gstin} · +91 {r.agency.phone}</Text></View>
          <View style={{ alignItems: "flex-end" }}><Text style={{ fontSize: 13, fontWeight: 700, color: BRAND }}>PAYMENT RECEIPT</Text><Text>No. <Text style={{ fontWeight: 700 }}>{r.receiptNo}</Text></Text><Text>Date {r.date}</Text></View>
        </View>
        <Text style={{ fontSize: 10, lineHeight: 1.6 }}>Received with thanks from <Text style={{ fontWeight: 700 }}>{r.customer}</Text> (+91 {r.phone}) the sum of <Text style={{ fontWeight: 700 }}>₹{r.amount}</Text> ({r.amountWords}) by <Text style={{ fontWeight: 600 }}>{r.mode}</Text>{r.reference ? ` (ref. ${r.reference})` : ""} towards {r.against}.</Text>
        {r.allocations.length > 0 && (
          <View style={{ marginTop: 10 }}>
            <View style={{ flexDirection: "row", backgroundColor: BRAND }}>
              {["Applied to", "Late fee", "Interest", "Principal"].map((h, i) => <Text key={h} style={[s.th, i ? { width: 80, textAlign: "right" } : { flex: 1 }]}>{h}</Text>)}
            </View>
            {r.allocations.map((a, i) => (
              <View key={i} style={{ flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#e5e2da" }}>
                <Text style={[s.td, { flex: 1 }]}>{a.label}</Text>
                <Text style={[s.td, { width: 80, textAlign: "right" }]}>{a.lateFee}</Text>
                <Text style={[s.td, { width: 80, textAlign: "right" }]}>{a.interest}</Text>
                <Text style={[s.td, { width: 80, textAlign: "right" }]}>{a.principal}</Text>
              </View>
            ))}
          </View>
        )}
        {r.balanceAfter && <Text style={{ marginTop: 8 }}>Outstanding after this payment: <Text style={{ fontWeight: 700 }}>₹{r.balanceAfter}</Text></Text>}
        {r.notes && <Text style={{ marginTop: 4, color: GREY }}>{r.notes}</Text>}
        <View style={{ position: "absolute", bottom: 34, left: 30, right: 30, flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ color: GREY }}>Received by: {r.receivedBy ?? "—"}</Text>
          <Text style={{ borderTopWidth: 0.6, borderColor: "#888", paddingTop: 2 }}>Authorised signatory</Text>
        </View>
        <Text style={{ position: "absolute", bottom: 16, left: 30, fontSize: 7, color: GREY }}>Computer-generated receipt. Subject to realisation of cheque/online payment.</Text>
      </Page>
    </Document>,
  );
}
