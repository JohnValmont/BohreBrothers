import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { parseKey } from "@/lib/server/env";

describe("encryption key parsing", () => {
  it("accepts 64 hex characters", () => {
    const hex = randomBytes(32).toString("hex");
    expect(parseKey(hex)?.toString("hex")).toBe(hex);
  });
  it("accepts base64 and base64url of 32 bytes (Render generateValue)", () => {
    const raw = randomBytes(32);
    expect(parseKey(raw.toString("base64"))?.equals(raw)).toBe(true);
    expect(parseKey(raw.toString("base64url"))?.equals(raw)).toBe(true);
  });
  it("rejects anything that is not exactly 32 bytes", () => {
    expect(parseKey("1")).toBeNull();
    expect(parseKey(randomBytes(16).toString("hex"))).toBeNull();
    expect(parseKey(randomBytes(31).toString("base64"))).toBeNull();
  });
});
