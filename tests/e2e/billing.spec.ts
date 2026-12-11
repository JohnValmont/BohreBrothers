import { expect, test } from "@playwright/test";
import { login, trackErrors } from "./helpers";

test("create and issue a GST bill with accessories and pass-through insurance", async ({ page }) => {
  const errs = trackErrors(page);
  await login(page);
  await page.goto("/admin/billing/new");
  await page.fill("#cust", "a");
  await page.locator("#cust-list button").first().dispatchEvent("mousedown");
  await page.focus("#unit");
  await page.locator("#unit-list button").first().dispatchEvent("mousedown");
  await page.getByRole("button", { name: "+ Helmet (ISI)" }).click();
  await page.getByRole("button", { name: "+ Insurance premium (1+5 yr)" }).click();
  await page.getByRole("button", { name: "Full", exact: true }).click();
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Save & issue invoice" }).click();
  await page.waitForURL(/\/admin\/billing\/c[a-z0-9]{10,}$/, { timeout: 30_000 });
  await expect(page.getByText(/BB\/\d{4}-\d{2}\/\d{5}/).first()).toBeVisible();
  await expect(page.getByText(/CGST/).first()).toBeVisible();
  await expect(page.getByText(/SGST/).first()).toBeVisible();

  const pdf = await page.request.get(page.url().replace("/admin/billing/", "/api/invoices/") + "/pdf");
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
  errs.expectNone();
});

test("issue a bill on in-house EMI and get a repayment plan", async ({ page }) => {
  await login(page);
  await page.goto("/admin/billing/new");
  await page.fill("#cust", "a"); await page.locator("#cust-list button").first().dispatchEvent("mousedown");
  await page.focus("#unit"); await page.locator("#unit-list button").first().dispatchEvent("mousedown");
  await page.getByLabel(/In-house EMI/).check();
  await page.getByLabel(/^Down payment/).first().fill("30000");
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Save & issue invoice" }).click();
  await page.waitForURL(/\/admin\/billing\/c[a-z0-9]{10,}$/, { timeout: 30_000 });
  await expect(page.getByText(/In-house EMI/i).first()).toBeVisible();
  await expect(page.locator('a[href^="/admin/emi/c"]').first()).toBeVisible();
});
