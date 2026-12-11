import { describe, expect, it } from "vitest";
import { normaliseDate, parseCsv } from "@/lib/server/import";
import { moneyCell, safeCell } from "@/lib/server/export";

describe("CSV parser", () => {
  it("handles quotes, embedded commas, escaped quotes and CRLF", () => {
    expect(parseCsv('a,b\r\n"Kumar, Anil","say ""hi"""\r\nx,\n')).toEqual([["a", "b"], ["Kumar, Anil", 'say "hi"'], ["x", ""]]);
  });
  it("keeps a last line without newline", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("date normalisation", () => {
  it("accepts ISO and Indian day-first formats", () => {
    expect(normaliseDate("2026-12-01")).toBe("2026-12-01");
    expect(normaliseDate("1/12/2026")).toBe("2026-12-01");
    expect(normaliseDate("01-02-2026")).toBe("2026-02-01");
  });
  it("leaves unknown formats for the validator to reject", () => {
    expect(normaliseDate("Dec 1")).toBe("Dec 1");
  });
});

describe("spreadsheet safety", () => {
  it("neutralises formula injection", () => {
    expect(safeCell("=HYPERLINK(\"x\")")).toBe("'=HYPERLINK(\"x\")");
    expect(safeCell("+91 98")).toBe("'+91 98");
    expect(safeCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(safeCell("Ramesh")).toBe("Ramesh");
  });
  it("writes money to two decimals without float drift", () => {
    expect(moneyCell("0.1")).toBe(0.1);
    expect(moneyCell("123456789.995")).toBe(123456790); // half-up to paise, then exact
    expect(moneyCell(null)).toBeNull();
  });
});
