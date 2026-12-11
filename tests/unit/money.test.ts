import { describe, expect, it } from "vitest";
import { amountInWords, D, formatINR, formatINRCompact, groupIndian, integerToIndianWords, paise, sum } from "@/lib/core/money";

describe("money", () => {
  it("never uses binary floating point", () => {
    expect(sum(["0.1", "0.2"]).toString()).toBe("0.3");
    expect(D(0.1).plus(0.2).eq("0.3")).toBe(true);
  });
  it("rounds half-up to paise", () => {
    expect(paise("10.005").toFixed(2)).toBe("10.01");
    expect(paise("10.004").toFixed(2)).toBe("10.00");
    expect(paise("-10.005").toFixed(2)).toBe("-10.01");
  });
  it("groups digits the Indian way", () => {
    expect(groupIndian("1234567")).toBe("12,34,567");
    expect(groupIndian("100")).toBe("100");
    expect(groupIndian("1000")).toBe("1,000");
    expect(groupIndian("123456789")).toBe("12,34,56,789");
    expect(formatINR("125000.5")).toBe("₹1,25,000.50");
    expect(formatINR("-5000", { decimals: 0 })).toBe("-₹5,000");
  });
  it("formats compact units", () => {
    expect(formatINRCompact("450000")).toBe("₹4.5 L");
    expect(formatINRCompact("12500000")).toBe("₹1.25 Cr");
    expect(formatINRCompact("950")).toBe("₹950");
  });
  it("spells amounts in the Indian system", () => {
    expect(integerToIndianWords("0")).toBe("Zero");
    expect(integerToIndianWords("115")).toBe("One Hundred Fifteen");
    expect(integerToIndianWords("100000")).toBe("One Lakh");
    expect(integerToIndianWords("1234567")).toBe("Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven");
    expect(integerToIndianWords("1000000000")).toBe("One Hundred Crore");
    expect(amountInWords("105000.50")).toBe("Rupees One Lakh Five Thousand and Fifty Paise Only");
    expect(amountInWords("89999")).toBe("Rupees Eighty Nine Thousand Nine Hundred Ninety Nine Only");
  });
});
