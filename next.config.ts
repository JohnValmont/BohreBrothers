import type { NextConfig } from "next";

const csp = [
  "default-src 'self'",
  // Next.js injects inline bootstrap scripts; tesseract.js (admin OCR) runs a self-hosted worker + wasm core from /ocr.
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'" + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src https://www.google.com https://maps.google.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

// Split deployment: when API_ORIGIN is set at build time (on Vercel), every /api request is proxied to that server
// (the Render service), same-origin from the browser's point of view, so cookies and CSRF checks keep working.
const apiOrigin = process.env.API_ORIGIN?.replace(/\/+$/, "");
if (apiOrigin && !/^https?:\/\/[^/]+$/.test(apiOrigin)) throw new Error("API_ORIGIN must be an origin such as https://bohre-api.onrender.com");

const nextConfig: NextConfig = {
  // Vercel packages the app itself; standalone output is for the Docker image (Render, docker compose).
  output: process.env.VERCEL ? undefined : "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["@node-rs/argon2", "@react-pdf/renderer", "exceljs", "@prisma/client"],
  outputFileTracingIncludes: { "/**": ["./assets/fonts/**"] },
  experimental: {
    serverActions: { bodySizeLimit: "10mb" },
    // Keep pages the user has already opened in the browser for 30 s (Next.js's own default before v15), so going
    // back to a tab is instant instead of another server round trip. Every Server Action here calls revalidatePath,
    // which clears this cache, so a user's own changes always show at once. Login and logout set the session cookie
    // in a Server Action, which clears it as well (checked: a new sign-in never reuses the previous session's pages).
    // `static` (default 5 min) also covers the sidebar's hover prefetches; 30 s keeps those as fresh.
    staleTimes: { dynamic: 30, static: 30 },
  },
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  async rewrites() {
    return apiOrigin ? { beforeFiles: [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }], afterFiles: [], fallback: [] } : [];
  },
  async redirects() {
    return [{ source: "/", destination: "/en", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
          ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
};

export default nextConfig;
