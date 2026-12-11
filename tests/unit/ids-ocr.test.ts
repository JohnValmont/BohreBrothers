import { describe, expect, it } from "vitest";
import { isValidAadhaar, isValidIndianMobile, isValidPAN, isValidRegistrationNo, maskAadhaar, verhoeffDigit } from "@/lib/core/ids";
import { extractFields } from "@/lib/core/ocr-parse";
import { addMonthsClamped, dateOnly, financialYear, toISODate } from "@/lib/core/dates";

const aadhaar = (() => { const b = "23456789012"; return b + verhoeffDigit(b); })();

describe("identity validation", () => {
  it("validates Aadhaar with Verhoeff", () => {
    expect(isValidAadhaar(aadhaar)).toBe(true);
    expect(isValidAadhaar(aadhaar.slice(0, 11) + ((Number(aadhaar[11]) + 1) % 10))).toBe(false);
    expect(isValidAadhaar("123456789012")).toBe(false); // cannot start with 1
  });
  it("validates PAN, phone and registration numbers", () => {
    expect(isValidPAN("ABCPE1234F")).toBe(true);
    expect(isValidPAN("ABCXE1234F")).toBe(false);
    expect(isValidIndianMobile("+91 98260 12345")).toBe(true);
    expect(isValidIndianMobile("5826012345")).toBe(false);
    expect(isValidRegistrationNo("MP07 AB 1234")).toBe(true);
    expect(isValidRegistrationNo("22BH1234AA")).toBe(true);
    expect(maskAadhaar("4321")).toBe("XXXX XXXX 4321");
  });
});

describe("dates", () => {
  it("computes Indian financial years", () => {
    expect(financialYear(dateOnly("2026-03-31"))).toBe("2025-26");
    expect(financialYear(dateOnly("2026-04-01"))).toBe("2026-27");
  });
  it("adds months with clamping and keeps the preferred day", () => {
    expect(toISODate(addMonthsClamped(dateOnly("2028-01-31"), 1))).toBe("2028-02-29");
    expect(toISODate(addMonthsClamped(dateOnly("2026-01-31"), 2, 31))).toBe("2026-03-31");
    expect(() => dateOnly("2026-02-30")).toThrow();
  });
});

describe("OCR field extraction", () => {
  it("reads an Aadhaar card and trusts only checksum-valid numbers", () => {
    const text = `GOVERNMENT OF INDIA\nRamesh Kumar Bohre\nDOB: 14/08/1988\nMALE\n${aadhaar.slice(0, 4)} ${aadhaar.slice(4, 8)} ${aadhaar.slice(8)}\nMobile 9826012345`;
    const f = Object.fromEntries(extractFields(text, "aadhaar").map((x) => [x.key, x]));
    expect(f.aadhaar.value).toBe(aadhaar);
    expect(f.aadhaar.confidence).toBe("high");
    expect(f.dob.value).toBe("1988-08-14");
    expect(f.name.value).toBe("Ramesh Kumar Bohre");
    expect(f.gender.value).toBe("Male");
  });
  it("reads a chassis plate", () => {
    const text = "MFD BY: VOLTRIDE MOTORS\nCHASSIS NO: MD9VR25A1R1234567\nMOTOR NO : BLDC-72-889123\nBATTERY SR NO: LFP60V-2024-00981";
    const f = Object.fromEntries(extractFields(text, "chassis_plate").map((x) => [x.key, x.value]));
    expect(f.chassisNo).toBe("MD9VR25A1R1234567");
    expect(f.motorNo).toBe("BLDC-72-889123");
    expect(f.batteryNo).toBe("LFP60V-2024-00981");
  });
  it("reads an invoice", () => {
    const text = "TAX INVOICE\nInvoice No: VR/24-25/0912\nInvoice Date: 03-Mar-2026\nGSTIN: 27AAPFU0939F1ZV\nHSN Code: 87116010\nGrand Total: Rs. 1,04,999.00";
    const f = Object.fromEntries(extractFields(text, "invoice").map((x) => [x.key, x.value]));
    expect(f.invoiceNo).toBe("VR/24-25/0912");
    expect(f.invoiceDate).toBe("2026-03-03");
    expect(f.gstin).toBe("27AAPFU0939F1ZV");
    expect(f.total).toBe("104999.00");
    expect(f.hsn).toBe("87116010");
  });
  it("reads an insurance/RC document", () => {
    const text = "ICICI Lombard General Insurance Company Ltd\nPolicy No: 3005/ABC/123456789\nRegistration No: MP 07 ZX 4521\nPeriod of Insurance: 01/04/2026 to 31/03/2027";
    const f = Object.fromEntries(extractFields(text, "insurance").map((x) => [x.key, x.value]));
    expect(f.policyNo).toBe("3005/ABC/123456789");
    expect(f.registrationNo).toBe("MP07ZX4521");
  });
});
