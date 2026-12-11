import "server-only";
import type { NextRequest } from "next/server";

/** CSRF defence for JSON route handlers: state-changing requests must come from our own origin. */
export function sameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "same-origin";
  let host: string;
  try { host = new URL(origin).host; } catch { return false; }
  // Behind a proxy (Vercel forwarding /api to the API server) Host is the API server's own name, so the public
  // host arrives in x-forwarded-host. A cross-site page cannot set that header, so trusting it keeps CSRF closed.
  const allowed = [req.headers.get("host"), req.headers.get("x-forwarded-host")?.split(",")[0]?.trim(), appHost()];
  return allowed.includes(host);
}

function appHost() {
  try { return process.env.APP_URL ? new URL(process.env.APP_URL).host : null; } catch { return null; }
}
