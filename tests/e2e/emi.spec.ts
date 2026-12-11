import { expect, test } from "@playwright/test";
import { login, trackErrors } from "./helpers";

test("record an EMI payment from a plan and get a receipt", async ({ page, context }) => {
  const errs = trackErrors(page);
  await login(page, "accounts@bohre.demo");
  await page.goto("/admin/emi?tab=plans");
  await page.locator('a[href^="/admin/emi/c"]').first().click();
  await page.waitForURL(/\/admin\/emi\/c[a-z0-9]+$/);
  const receiptsBefore = await page.getByText(/RC\/\d{4}-\d{2}\/\d{5}/).count();
  await page.getByRole("button", { name: /Record EMI payment/ }).click();
  await page.fill("#ea", "500");
  const popup = context.waitForEvent("page").catch(() => null);
  await page.getByRole("button", { name: "Save & print receipt" }).click();
  await expect.poll(async () => page.getByText(/RC\/\d{4}-\d{2}\/\d{5}/).count(), { timeout: 20_000 }).toBeGreaterThan(receiptsBefore);
  const tab = await popup;
  if (tab) await tab.close();
  errs.expectNone();
});
