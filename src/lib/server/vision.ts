import "server-only";
import { z } from "zod";
import { env } from "./env";
import type { ExtractedField } from "@/lib/core/ocr-parse";
import { isValidAadhaar, isValidPAN, isValidRegistrationNo, isValidIndianMobile } from "@/lib/core/ids";
import { isValidGSTIN } from "@/lib/core/gst";

export const VISION_KEYS = {
  name: "Name", fatherName: "Father / spouse name", dob: "Date of birth", gender: "Gender", aadhaar: "Aadhaar number", pan: "PAN",
  address: "Address", city: "City", pincode: "PIN code", phone: "Mobile", chassisNo: "Chassis no.", motorNo: "Motor no.", batteryNo: "Battery no.",
  chargerNo: "Charger no.", registrationNo: "Registration no.", invoiceNo: "Invoice no.", invoiceDate: "Invoice date", gstin: "GSTIN", hsn: "HSN code",
  total: "Total amount", insurer: "Insurer", policyNo: "Policy no.", insuranceExpiry: "Policy expiry",
} as const;
type Key = keyof typeof VISION_KEYS;

const Result = z.object({
  documentType: z.enum(["aadhaar", "pan", "chassis_plate", "invoice", "rc", "insurance", "other"]),
  fields: z.array(z.object({ key: z.enum(Object.keys(VISION_KEYS) as [Key, ...Key[]]), value: z.string() })),
});

export const visionConfigured = () => !!env().ANTHROPIC_API_KEY;

const PROMPT = `You read photos of Indian documents for an electric-vehicle dealership: Aadhaar and PAN cards, vehicle chassis/motor/battery plates, supplier invoices, RC books and insurance policies.
Return only fields you can actually read in the image; never guess or fill in a value that is not visible. Copy identifiers exactly (keep letters and digits, drop spaces inside Aadhaar numbers).
Dates as YYYY-MM-DD. Amounts as plain numbers without currency symbols or commas. For a masked Aadhaar (XXXX XXXX 1234) return it as printed.`;

/**
 * Sends one image to Claude and returns candidate fields. The same validators used for Tesseract output
 * then set confidence, so a checksum-valid Aadhaar/PAN/GSTIN is "high" and everything else must be reviewed.
 * The image is not stored by this app; see SECURITY.md for the data-handling note on sending KYC images to an API.
 */
export async function extractWithVision(image: Buffer, mime: "image/jpeg" | "image/png" | "image/webp"): Promise<{ documentType: string; fields: ExtractedField[] }> {
  const e = env();
  // The SDK is loaded on the first scan, so the Scan page itself opens without it.
  const [{ default: Anthropic }, { zodOutputFormat }] = await Promise.all([import("@anthropic-ai/sdk"), import("@anthropic-ai/sdk/helpers/zod")]);
  const client = new Anthropic({ apiKey: e.ANTHROPIC_API_KEY });
  const response = await client.beta.messages.parse({
    model: e.OCR_VISION_MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: zodOutputFormat(Result) },
    system: PROMPT,
    messages: [{ role: "user", content: [
      { type: "image", source: { type: "base64", media_type: mime, data: image.toString("base64") } },
      { type: "text", text: "Extract the fields from this document." },
    ] }],
  });
  if (response.stop_reason === "refusal") throw new Error("The model declined to read this image.");
  const parsed = response.parsed_output;
  if (!parsed) throw new Error("Could not read a structured answer from the model.");
  const conf = (k: Key, v: string): ExtractedField["confidence"] => {
    const s = v.replace(/\s/g, "").toUpperCase();
    if (k === "aadhaar") return isValidAadhaar(s) ? "high" : "low";
    if (k === "pan") return isValidPAN(s) ? "high" : "low";
    if (k === "gstin") return isValidGSTIN(s) ? "high" : "low";
    if (k === "registrationNo") return isValidRegistrationNo(s) ? "high" : "medium";
    if (k === "phone") return isValidIndianMobile(s) ? "high" : "low";
    return "medium";
  };
  const seen = new Set<string>();
  const fields = parsed.fields.filter((f) => f.value.trim() && !seen.has(f.key) && seen.add(f.key)).map((f) => ({
    key: f.key, label: VISION_KEYS[f.key], value: ["aadhaar", "pan", "gstin", "chassisNo", "motorNo", "batteryNo", "chargerNo", "registrationNo"].includes(f.key) ? f.value.replace(/\s/g, "").toUpperCase() : f.value.trim(), confidence: conf(f.key, f.value),
  }));
  return { documentType: parsed.documentType, fields };
}
