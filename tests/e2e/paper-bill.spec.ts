import path from "node:path";
import { expect, test } from "@playwright/test";
import { login, trackErrors } from "./helpers";
import { normalizePaperBill } from "../../src/lib/core/paper-bill";
import { paperBill011Raw } from "../fixtures/paper-bill-011";

// The AI call is replaced by what the reader returns for this photo, so the test checks everything around it:
// review screen, number checks, stock lookup, saving, issuing and the dated receipts. CI sets a dummy ANTHROPIC_API_KEY
// only so the AI button is shown; the request never leaves the browser.
test("scans handwritten bill no. 011, flags the paper's GST and deposit, and saves it as an issued bill with two receipts", async ({ page }) => {
  const errors = trackErrors(page);
  await page.route("**/api/ocr/paper-bill", (r) => r.fulfill({ json: { isSaleBill: true, bill: normalizePaperBill(paperBill011Raw), checks: [] } }));
  await login(page);
  await page.goto("/admin/billing");
  await page.getByRole("link", { name: "Scan paper bill" }).click();
  await page.waitForURL(/\/admin\/scan\/bill$/);
  await page.setInputFiles("input[type=file]", path.join(__dirname, "fixtures", "paper-bill-011.png"));
  await page.getByRole("button", { name: "Read handwriting with AI" }).click();

  await expect(page.locator("#pb-phone")).toHaveValue("6261768125");
  await expect(page.locator("#pb-chassisNo")).toHaveValue("YYK202507053577");
  await expect(page.locator("#pb-billDate")).toHaveValue("2026-10-16");
  await expect(page.getByText(/GST included in a ₹65,000 price is ₹3,095.24/).first()).toBeVisible();
  await expect(page.getByText(/add up to ₹10,000, but "जमा" reads ₹40,000/).first()).toBeVisible();

  // Staff resolve the deposit: ₹30,000 cash on the bill date plus the ₹10,000 bank transfer.
  await page.getByRole("button", { name: "Add payment" }).click();
  await page.fill("#pa1", "30000");
  await page.fill("#pd1", "16/10/26");
  await expect(page.getByText(/reads ₹40,000/)).toHaveCount(0);

  await expect(page.getByText("is not in stock yet")).toBeVisible();
  await page.selectOption("#pb-catalogue-model", { index: 1 });
  await page.fill("#pb-cost", "52000");
  const save = page.getByRole("button", { name: "Save & issue bill" });
  await expect(save).toBeDisabled(); // until the paper has been compared
  await page.getByLabel(/I have compared every field/).check();
  page.once("dialog", (d) => d.accept());
  await save.click();

  await page.waitForURL(/\/admin\/billing\/(?!new)[\w-]+$/);
  await expect(page.getByText(/paper bill no\. 011/).first()).toBeVisible();
  await expect(page.getByText(/BB\/2026-27\/\d{5}/).first()).toBeVisible();
  await expect(page.getByText("₹65,000").first()).toBeVisible();
  await expect(page.getByText("₹25,000").first()).toBeVisible(); // balance after the two receipts
  errors.expectNone();
});
