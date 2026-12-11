import { z } from "zod";
import { isValidAadhaar, isValidIndianMobile, isValidPAN, normalizePhone } from "./core/ids";
import { isValidGSTIN } from "./core/gst";

// Zod otherwise probes `new Function` to decide whether to compile validators, which our Content-Security-Policy
// blocks (no 'unsafe-eval') and the browser reports as a violation on every form page. Skip the probe.
z.config({ jitless: true });

// Shared by client forms and server actions so both sides enforce the same rules.

const trimmed = (max = 200) => z.string().trim().max(max);
const optionalText = (max = 500) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));
export const money = z
  .string()
  .trim()
  .regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter an amount like 12500 or 12500.50");
export const optionalMoney = z.union([money, z.literal("")]).optional().transform((v) => (v ? v : undefined));
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
export const optionalDate = z.union([isoDate, z.literal("")]).optional().transform((v) => (v ? v : undefined));
export const phone = z.string().trim().refine(isValidIndianMobile, "Enter a valid 10-digit mobile number").transform(normalizePhone);
export const optionalPhone = z.union([phone, z.literal("")]).optional().transform((v) => (v ? v : undefined));

export const PAYMENT_MODES = ["CASH", "UPI", "CARD", "BANK_TRANSFER", "CHEQUE", "IN_HOUSE_EMI", "FINANCE"] as const;
export const PAYMENT_MODE_LABEL: Record<(typeof PAYMENT_MODES)[number], string> = {
  CASH: "Cash", UPI: "UPI", CARD: "Card", BANK_TRANSFER: "Bank transfer", CHEQUE: "Cheque", IN_HOUSE_EMI: "In-house EMI", FINANCE: "Bank / NBFC finance",
};

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter your email"),
  password: z.string().min(1, "Enter your password").max(200),
});

export const enquirySchema = z.object({
  name: trimmed(80).min(2, "Please enter your name"),
  phone,
  city: optionalText(60),
  modelId: optionalText(40),
  type: z.enum(["ENQUIRY", "TEST_DRIVE", "CALLBACK"]).default("ENQUIRY"),
  preferredDate: optionalDate,
  message: optionalText(600),
  locale: z.enum(["en", "hi"]).default("en"),
  website: z.string().max(0, "spam").optional(), // honeypot
});

export const customerSchema = z.object({
  name: trimmed(100).min(2, "Name is required"),
  phone,
  altPhone: optionalPhone,
  email: z.union([z.string().trim().email(), z.literal("")]).optional().transform((v) => v || undefined),
  addressLine: optionalText(300),
  city: optionalText(80),
  state: optionalText(80),
  stateCode: z.union([z.string().regex(/^\d{2}$/), z.literal("")]).optional().transform((v) => v || undefined),
  pincode: z.union([z.string().regex(/^[1-9]\d{5}$/, "6-digit PIN"), z.literal("")]).optional().transform((v) => v || undefined),
  dob: optionalDate,
  aadhaar: z.union([z.string().refine(isValidAadhaar, "Aadhaar number is not valid (checksum failed)"), z.literal("")]).optional().transform((v) => (v ? v.replace(/\D/g, "") : undefined)),
  pan: z.union([z.string().trim().toUpperCase().refine(isValidPAN, "PAN format is ABCDE1234F"), z.literal("")]).optional().transform((v) => v || undefined),
  gstin: z.union([z.string().trim().toUpperCase().refine(isValidGSTIN, "GSTIN is not valid"), z.literal("")]).optional().transform((v) => v || undefined),
  nomineeName: optionalText(100),
  nomineeRelation: optionalText(40),
  nomineePhone: optionalPhone,
  ref1Name: optionalText(80), ref1Phone: optionalPhone, ref1Relation: optionalText(40),
  ref2Name: optionalText(80), ref2Phone: optionalPhone, ref2Relation: optionalText(40),
  notes: optionalText(2000),
});

export const transactionSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE"]),
  categoryId: z.string().min(1, "Pick a category"),
  amount: money.refine((v) => Number(v) > 0, "Amount must be more than zero"),
  date: isoDate,
  mode: z.enum(PAYMENT_MODES),
  party: optionalText(120),
  reference: optionalText(120),
  notes: optionalText(1000),
  clientRef: optionalText(64),
});

export const unitSchema = z.object({
  modelId: z.string().min(1, "Pick a model"),
  variantId: optionalText(40),
  color: trimmed(40).min(1, "Colour is required"),
  chassisNo: z.string().trim().toUpperCase().regex(/^[A-Z0-9\-]{6,20}$/, "Chassis no. should be 6–20 letters/digits"),
  motorNo: z.string().trim().toUpperCase().regex(/^[A-Z0-9\-]{4,24}$/, "Motor no. should be 4–24 letters/digits"),
  batteryNo: z.string().trim().toUpperCase().regex(/^[A-Z0-9\-]{4,24}$/, "Battery no. should be 4–24 letters/digits"),
  chargerNo: z.union([z.string().trim().toUpperCase().regex(/^[A-Z0-9\-]{4,24}$/), z.literal("")]).optional().transform((v) => v || undefined),
  purchasePrice: money,
  supplierId: optionalText(40),
  purchaseId: optionalText(40),
  purchaseDate: isoDate,
  status: z.enum(["IN_STOCK", "RESERVED"]).default("IN_STOCK"),
  notes: optionalText(500),
});

export const lineSchema = z.object({
  kind: z.enum(["VEHICLE", "ACCESSORY", "SERVICE", "BATTERY", "CHARGER", "INSURANCE", "REGISTRATION", "OTHER_CHARGE"]),
  description: trimmed(200).min(1, "Description required"),
  details: optionalText(300),
  hsn: z.union([z.string().regex(/^\d{4,8}$/, "HSN is 4–8 digits"), z.literal("")]).optional().transform((v) => v || undefined),
  qty: z.string().regex(/^\d{1,6}(\.\d{1,2})?$/).refine((v) => Number(v) > 0, "Qty > 0"),
  rate: money,
  discount: optionalMoney,
  gstRate: z.enum(["0", "5", "12", "18", "28"]),
  unitId: optionalText(40),
});

export const emiTermsSchema = z.object({
  downPayment: money,
  annualRate: z.string().regex(/^\d{1,2}(\.\d{1,3})?$/, "Rate like 12 or 11.5"),
  method: z.enum(["FLAT", "REDUCING"]),
  tenureMonths: z.coerce.number().int().min(1).max(120),
  firstDueDate: isoDate,
  processingFee: optionalMoney,
  lateFeeType: z.enum(["NONE", "FIXED", "PERCENT_OF_DUE", "PER_DAY"]),
  lateFeeValue: optionalMoney,
  graceDays: z.coerce.number().int().min(0).max(30),
});

export const invoiceSchema = z.object({
  customerId: z.string().min(1, "Choose a customer"),
  invoiceDate: isoDate,
  placeOfSupply: z.string().regex(/^\d{2}$/, "Choose the customer's state"),
  pricesIncludeGst: z.boolean(),
  paymentMode: z.enum(PAYMENT_MODES),
  notes: optionalText(1000),
  templateId: optionalText(40),
  items: z.array(lineSchema).min(1, "Add at least one line"),
  sale: z.object({
    salespersonId: optionalText(40),
    financerName: optionalText(120),
    loanAmount: optionalMoney,
    insurer: optionalText(120),
    policyNo: optionalText(60),
    insuranceStart: optionalDate,
    insuranceExpiry: optionalDate,
    subsidyScheme: optionalText(120),
    subsidyAmount: optionalMoney,
  }).prefault({}),
  emi: emiTermsSchema.optional(),
  initialPayment: z.object({ amount: optionalMoney, mode: z.enum(PAYMENT_MODES).default("CASH"), reference: optionalText(80) }).optional(),
});
export type InvoiceInput = z.input<typeof invoiceSchema>;
export type InvoiceData = z.output<typeof invoiceSchema>;

export const paymentSchema = z.object({
  amount: money.refine((v) => Number(v) > 0, "Amount must be more than zero"),
  mode: z.enum(PAYMENT_MODES),
  paidOn: isoDate,
  reference: optionalText(80),
  notes: optionalText(300),
});

export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of err.issues) {
    const k = i.path.join(".");
    if (!out[k]) out[k] = i.message;
  }
  return out;
}
