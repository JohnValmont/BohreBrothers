import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

// Tab switching keeps recently opened admin pages in the browser for 30 s (staleTimes in next.config.ts).
// These tests hold both sides of that: going back is served from the browser, and it never shows stale or
// another user's data.

async function openTab(page: Page, href: string) {
  await page.locator(`aside a[href="${href}"]`).first().click();
  await page.waitForFunction((h) => location.pathname === h && !document.querySelector("[role=status].animate-pulse") && !!document.querySelector("main h1"), href);
}

/** Counts navigation (not prefetch) requests for a page's server data. */
function countPageLoads(page: Page, href: string) {
  let n = 0;
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname === href && u.searchParams.has("_rsc") && !r.headers()["next-router-prefetch"]) n++;
  });
  return () => n;
}

test("going back to a tab opened moments ago is served from the browser", async ({ page }) => {
  await login(page);
  await openTab(page, "/admin/customers");
  await openTab(page, "/admin/leads");
  const loads = countPageLoads(page, "/admin/customers");
  await openTab(page, "/admin/customers");
  expect(loads()).toBe(0);
});

test("a change made on one tab shows on a tab opened before it", async ({ page }) => {
  const amount = `${1000 + Math.floor(Math.random() * 8000)}.37`;
  await login(page);
  await openTab(page, "/admin/audit");
  await openTab(page, "/admin/finance");
  await page.getByRole("button", { name: "Add entry" }).click();
  await page.fill("#t-amount", amount);
  const cats = await page.locator("#t-cat option").evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value).filter(Boolean));
  await page.selectOption("#t-cat", cats[0]);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await openTab(page, "/admin/audit");
  await expect(page.locator("main")).toContainText(amount);
});

test("after sign-out, the next user never sees the previous user's cached pages", async ({ page }) => {
  await login(page);
  await openTab(page, "/admin/customers");
  await expect(page.locator("main").getByRole("link", { name: "Excel" })).toBeVisible(); // owner can export
  await page.getByRole("button", { name: /sign out|log out/i }).first().click();
  await page.waitForURL(/\/login/);
  await page.fill("#email", "staff@bohre.demo");
  await page.fill("#password", "Demo@12345");
  await Promise.all([page.waitForURL(/\/admin/), page.click("button[type=submit]")]);
  await openTab(page, "/admin/customers");
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator("main").getByRole("link", { name: "Excel" })).toHaveCount(0); // staff cannot
});
