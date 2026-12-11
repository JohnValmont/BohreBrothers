import { expect, test, type Page } from "@playwright/test";
import { login, trackErrors } from "./helpers";

// Reads the rupee figure shown in a Stat card, e.g. "₹1,97,137" → 197137.
async function statValue(page: Page, label: string) {
  const card = page.locator(".card", { has: page.getByText(label, { exact: true }) }).first();
  const text = await card.locator("p.num").first().innerText();
  return Number(text.replace(/[^\d-]/g, "")) * (text.includes("-") || text.includes("−") ? -1 : 1);
}

test("owner sees cash, bank, dues, budgets, bills and GST on one page", async ({ page }) => {
  const errors = trackErrors(page);
  await login(page);
  await page.goto("/admin/money");
  await expect(page.getByRole("heading", { name: "Owner's money" })).toBeVisible();
  for (const t of ["Money in vs money out", "Spending vs budget", "Monthly bills", "Who owes you", "What you owe", "GST estimate", "Capital, drawings and transfers"]) {
    await expect(page.getByText(t, { exact: true }).first()).toBeVisible();
  }
  await page.goto("/admin/money/book?account=BANK");
  await expect(page.getByRole("heading", { name: "Bank book" })).toBeVisible();
  await expect(page.getByRole("cell", { name: /Receipt|Supplier|Expense/ }).first()).toBeVisible();
  errors.expectNone();
});

test("paying a monthly bill adds an expense and marks it paid", async ({ page }) => {
  await login(page);
  await page.goto("/admin/money");
  const row = page.locator("li", { hasText: "Internet & phone" });
  await row.getByRole("button", { name: "Pay" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(row.getByText("Paid", { exact: true })).toBeVisible();
  await page.goto("/admin/finance?preset=month&q=Internet");
  await expect(page.getByText(/Internet & phone ·/).first()).toBeVisible();
});

test("an owner drawing lowers the cash balance by the same amount", async ({ page }) => {
  await login(page);
  await page.goto("/admin/money");
  const before = await statValue(page, "Cash in hand (book)");
  await page.getByRole("button", { name: "Owner entry" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("What happened").selectOption("DRAWING");
  await dlg.getByLabel(/^Account/).selectOption("CASH");
  await dlg.getByLabel("Amount ₹").fill("1000");
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => statValue(page, "Cash in hand (book)")).toBe(before - 1000);
});

test("manager closes the day blind; owner sees the difference", async ({ page }) => {
  await login(page, "manager@bohre.demo");
  await page.goto("/admin/money");
  await expect(page).toHaveURL(/denied=money\.view/);
  await page.goto("/admin/money/close");
  await expect(page.getByText("Today in the cash book")).toHaveCount(0);
  await page.getByLabel("₹500 notes").fill("10");
  await page.getByLabel("₹100 notes").fill("3");
  await expect(page.getByText("₹5,300.00")).toBeVisible();
  await page.getByRole("button", { name: "Close the day" }).click();
  await expect(page.getByText("Today is closed")).toBeVisible();

  await page.context().clearCookies();
  await login(page);
  await page.goto("/admin/money/close");
  const first = page.locator("tbody tr").first();
  await expect(first).toContainText("₹5,300.00");
  await expect(first.getByText(/Short|Excess|Matched/)).toBeVisible();
});
