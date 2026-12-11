import "server-only";
import type { NextRequest } from "next/server";

/** CSRF defence for JSON route handlers: state-changing requests must come from our own origin. */
export function sameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "same-origin";
  try { return new URL(origin).host === req.headers.get("host"); } catch { return false; }
}
