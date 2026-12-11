#!/usr/bin/env node
/**
 * Runs a scheduled job on the API server: `node scripts/trigger.mjs reminders|backup`.
 * Used by the Render cron jobs in render.yaml, which reach the API over Render's private network
 * (API_HOSTPORT, e.g. bohre-api:3000). Elsewhere set API_URL to the server's https address.
 * No dependencies, so the cron job needs no install step.
 */
const job = process.argv[2];
if (!["reminders", "backup"].includes(job)) {
  console.error("usage: node scripts/trigger.mjs reminders|backup");
  process.exit(2);
}
const base = process.env.API_URL || (process.env.API_HOSTPORT ? `http://${process.env.API_HOSTPORT}` : "");
const secret = process.env.CRON_SECRET;
if (!base || !secret) {
  console.error("Set API_URL (or API_HOSTPORT) and CRON_SECRET");
  process.exit(2);
}
const started = Date.now();
try {
  const res = await fetch(new URL(`/api/cron/${job}`, base), {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(15 * 60_000),
  });
  const body = await res.text();
  console.log(`[${job}] HTTP ${res.status} in ${Date.now() - started} ms: ${body.slice(0, 500)}`);
  process.exit(res.ok ? 0 : 1);
} catch (e) {
  console.error(`[${job}] failed after ${Date.now() - started} ms:`, e instanceof Error ? e.message : e);
  process.exit(1);
}
