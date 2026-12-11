import { describe, expect, it } from "vitest";
import { niceScale } from "@/components/admin/chart-plot";

describe("niceScale", () => {
  it("covers the data with round ticks starting at zero", () => {
    const s = niceScale(0, 1_234_567);
    expect(s.lo).toBe(0);
    expect(s.hi).toBeGreaterThanOrEqual(1_234_567);
    expect(s.ticks[0]).toBe(0);
    expect(s.ticks.at(-1)).toBe(s.hi);
    const step = s.ticks[1] - s.ticks[0];
    expect([1, 2, 2.5, 5].map((m) => m * 10 ** Math.floor(Math.log10(step)))).toContain(step);
  });
  it("handles negative values (losses) and a flat series", () => {
    const s = niceScale(-35_000, 120_000);
    expect(s.lo).toBeLessThanOrEqual(-35_000);
    expect(s.ticks).toContain(0);
    expect(niceScale(0, 0).hi).toBeGreaterThan(0);
  });
});
