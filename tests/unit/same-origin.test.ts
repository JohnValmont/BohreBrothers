import { afterEach, describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import { sameOrigin } from "@/lib/server/http";

const req = (h: Record<string, string>) => ({ headers: new Headers(h) }) as unknown as NextRequest;

describe("sameOrigin (CSRF check for JSON routes)", () => {
  afterEach(() => { delete process.env.APP_URL; });

  it("accepts a request from the host it was sent to", () => {
    expect(sameOrigin(req({ origin: "https://shop.example", host: "shop.example" }))).toBe(true);
  });

  it("accepts the public host forwarded by a proxy (Vercel in front of the API server)", () => {
    expect(sameOrigin(req({ origin: "https://shop.example", host: "bohre-api.onrender.com", "x-forwarded-host": "shop.example" }))).toBe(true);
  });

  it("accepts APP_URL's host", () => {
    process.env.APP_URL = "https://shop.example";
    expect(sameOrigin(req({ origin: "https://shop.example", host: "bohre-api.onrender.com" }))).toBe(true);
  });

  it("refuses another site, also behind the proxy", () => {
    process.env.APP_URL = "https://shop.example";
    expect(sameOrigin(req({ origin: "https://evil.example", host: "bohre-api.onrender.com", "x-forwarded-host": "shop.example" }))).toBe(false);
    expect(sameOrigin(req({ origin: "https://evil.example", host: "shop.example" }))).toBe(false);
  });

  it("refuses a malformed origin, and a missing one unless the browser says same-origin", () => {
    expect(sameOrigin(req({ origin: "not a url", host: "shop.example" }))).toBe(false);
    expect(sameOrigin(req({ host: "shop.example" }))).toBe(false);
    expect(sameOrigin(req({ host: "shop.example", "sec-fetch-site": "same-origin" }))).toBe(true);
  });
});
