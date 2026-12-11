// Bill template configuration — stored as JSON per template, edited with live preview in Settings → Bill templates.
export type TemplateConfig = {
  layout: "classic" | "minimal" | "bold";
  primary: string;
  accent: string;
  font: "Inter" | "NotoSans";
  title: string;
  logoDataUrl?: string | null; // small PNG/JPEG data URL (≤150 KB)
  show: {
    logo: boolean; hsn: boolean; discount: boolean; vehicleDetails: boolean; gstSummary: boolean; amountInWords: boolean;
    bankDetails: boolean; upi: boolean; warranty: boolean; signature: boolean; customerGstin: boolean;
  };
  warrantyText: string;
  terms: string[];
  footerNote: string;
  signatureLabel: string;
  stampText: string;
};

export const DEFAULT_TEMPLATE: TemplateConfig = {
  layout: "classic",
  primary: "#0b4f3c",
  accent: "#e2702a",
  font: "Inter",
  title: "TAX INVOICE",
  logoDataUrl: null,
  show: { logo: true, hsn: true, discount: true, vehicleDetails: true, gstSummary: true, amountInWords: true, bankDetails: true, upi: true, warranty: true, signature: true, customerGstin: true },
  warrantyText: "Vehicle warranty 3 years and battery warranty as per manufacturer policy from the date of invoice. Warranty does not cover physical damage, water ingress due to misuse, or unauthorised modifications.",
  terms: [
    "Goods once sold will not be taken back or exchanged.",
    "Insurance and registration charges are collected on behalf of the insurer and RTO and are not part of the taxable value.",
    "Delivery is subject to realisation of payment. Interest @18% p.a. applies on delayed payments.",
    "Subject to Gwalior jurisdiction.",
  ],
  footerNote: "Thank you for choosing electric. Service helpline: +91 98260 12345",
  signatureLabel: "For Bohre Brothers Electric Vehicles",
  stampText: "Authorised Signatory",
};

export function parseTemplate(json: unknown): TemplateConfig {
  const c = (json ?? {}) as Partial<TemplateConfig>;
  return { ...DEFAULT_TEMPLATE, ...c, show: { ...DEFAULT_TEMPLATE.show, ...(c.show ?? {}) }, terms: Array.isArray(c.terms) ? c.terms : DEFAULT_TEMPLATE.terms };
}
