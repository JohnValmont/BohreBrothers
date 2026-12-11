import path from "node:path";
import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("reads a specimen ID card on the device and prefills a new customer without putting KYC in the URL", async ({ page }) => {
  await login(page);
  await page.goto("/admin/scan");
  await page.setInputFiles("input[type=file]", path.join(__dirname, "fixtures", "aadhaar-specimen.png"));
  await page.getByRole("button", { name: /Read on this device/ }).click();
  await expect(page.locator("#f-aadhaar")).toHaveValue("234567890124", { timeout: 60_000 });
  await expect(page.locator("#f-name")).toHaveValue(/Ramesh Kumar Sharma/);
  await page.getByRole("button", { name: "Create customer from this" }).click();
  await page.waitForURL(/\/admin\/customers\/new$/);
  await expect(page.locator("#c-name")).toHaveValue(/Ramesh Kumar Sharma/);
  await expect(page.locator("#c-aadhaar")).toHaveValue("234567890124");
  expect(page.url()).not.toContain("2345");
});
