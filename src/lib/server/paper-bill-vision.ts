import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { env } from "./env";
import { PAPER_BILL_LABELS, PAPER_PAYMENT_MODES, normalizePaperBill, type PaperBill } from "@/lib/core/paper-bill";

const FIELD_KEYS: [string, ...string[]] = ["payments", ...Object.keys(PAPER_BILL_LABELS)];

const Read = z.object({
  isSaleBill: z.boolean().describe("false if the photo is not a filled-in sale bill"),
  billNo: z.string(), billDate: z.string(),
  customerName: z.string(), customerNameEnglish: z.string(), phone: z.string(), address: z.string(), city: z.string(),
  model: z.string(), color: z.string(), chassisNo: z.string(), motorNo: z.string(), batteryNo: z.string(), batterySpec: z.string(),
  controllerNo: z.string(), chargerNo: z.string(),
  rate: z.string(), gstRate: z.string(), gstAmount: z.string(), total: z.string(),
  payments: z.array(z.object({ amount: z.string(), date: z.string(), mode: z.enum(PAPER_PAYMENT_MODES), note: z.string() })),
  amountPaid: z.string(), balanceDue: z.string(),
  remarks: z.string(), remarksEnglish: z.string(),
  uncertain: z.array(z.enum(FIELD_KEYS)),
});

// Written against the shop's own printed pad (see docs/PAPER-BILLS.md). Labels are listed so the model maps each
// handwritten value to the right field instead of guessing from position.
const PROMPT = `You transcribe photos of handwritten sale bills from an Indian electric-scooter dealership in Madhya Pradesh.
The bill pad is printed in Hindi and filled in by hand, in Hindi (Devanagari) and English, often hurriedly.

Printed labels and the field each one fills:
- क्र. → billNo; दिनांक → billDate; नाम → customerName; मो. / मोबाइल → phone; पता → address (and city if a town is named, e.g. मुरैना → Morena)
- मोटर नं. → motorNo; कन्ट्रोलर / कंट्रोलर नं. → controllerNo; चार्जर नं. → chargerNo; चैसिस नं. → chassisNo
- मॉडल नं. → model, with any colour written next to it (e.g. "silver colour") → color
- बैटरी नं. → batteryNo; a bracket like [60V/32Ah] → batterySpec
- रेट / Rate column → rate; "GST 5%" → gstRate "5" and the amount next to it → gstAmount; टोटल → total
- जमा = paid, बकाया / बाकी = balance due. Each dated deposit is one entry in payments, e.g. "बैंक ट्रांसफर 10000/- जमा 13/11/26" is
  { amount "10000", date "13/11/26", mode BANK_TRANSFER }. नकद = CASH. Use CASH when no mode is written. Put the words written beside it in note.
  If one total "जमा" figure is written, put it in amountPaid too; do not invent a separate payment from a total.
- Any other handwriting (terms, promises, "office BR") → remarks verbatim, and an English translation in remarksEnglish.

Rules:
- Copy only what is written. Leave a field "" when it is blank, crossed out or unreadable. Never fill in a value from the printed template text,
  the shop's own details, GSTIN or phone numbers in the header, or the printed terms and conditions.
- Serial numbers (chassis, motor, battery, controller, charger): copy every letter and digit exactly, in order, without spaces. These are checked
  against stock, so a wrong character matters more than a missing one. When a character could be read two ways (0/O, 1/I/7, 5/S, 8/B, 2/Z),
  pick the most likely and add the field key to uncertain.
- Dates exactly as written (day/month/year). Amounts as written; Hindi digits are fine.
- customerNameEnglish: the name transliterated into English letters.
- Add to uncertain every field key whose value you are not confident about.`;

/**
 * Reads one photo of a paper bill. The answer is normalised (Hindi digits, day-first dates, ₹/commas/"/-" stripped);
 * the caller runs checkPaperBill and shows everything to staff before saving. The image is not stored by this call.
 */
export async function readPaperBill(image: Buffer, mime: "image/jpeg" | "image/png" | "image/webp"): Promise<{ isSaleBill: boolean; bill: PaperBill }> {
  const e = env();
  const client = new Anthropic({ apiKey: e.ANTHROPIC_API_KEY });
  const response = await client.beta.messages.parse({
    model: e.OCR_VISION_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    // Handwriting: spend more thought than the printed-card reader does. A misread chassis digit costs more than a few seconds.
    output_config: { effort: "high", format: zodOutputFormat(Read) },
    system: PROMPT,
    messages: [{ role: "user", content: [
      { type: "image", source: { type: "base64", media_type: mime, data: image.toString("base64") } },
      { type: "text", text: "Transcribe this bill." },
    ] }],
  });
  if (response.stop_reason === "refusal") throw new Error("The model declined to read this image.");
  if (response.stop_reason === "max_tokens") throw new Error("The model's answer was cut off.");
  const r = response.parsed_output;
  if (!r) throw new Error("Could not read a structured answer from the model.");
  const { isSaleBill, ...rest } = r;
  return { isSaleBill, bill: normalizePaperBill(rest as PaperBill) };
}
