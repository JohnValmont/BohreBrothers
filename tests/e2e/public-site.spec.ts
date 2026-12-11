import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers";

test("English and Hindi home pages render with SEO basics", async ({ page }) => {
  const errs = trackErrors(page);
  await page.goto("/en");
  await expect(page.locator("html")).toHaveAttribute("lang", /^en/);
  await expect(page.locator("h1")).toBeVisible();
  await expect(page.locator('link[rel="alternate"][hreflang="hi"]')).toHaveCount(1);
  await page.goto("/hi");
  await expect(page.locator("html")).toHaveAttribute("lang", /^hi/);
  errs.expectNone();
});

test("enquiry form validates the mobile number and then submits", async ({ page }) => {
  await page.goto("/en#enquiry");
  await page.fill("#enq-name", "E2E Visitor");
  await page.fill("#enq-phone", "12345");
  await page.locator("#enq-phone").press("Enter");
  await expect(page.getByText(/10-digit mobile/i).first()).toBeVisible();
  await page.fill("#enq-phone", `98${String(Date.now()).slice(-8)}`);
  await page.locator("#enq-phone").press("Enter");
  await expect(page.getByText(/thank|dhanyavaad|we will call/i).first()).toBeVisible();
});
