import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("wrong password is refused with a clear message", async ({ page }) => {
  await page.goto("/login");
  await page.fill("#email", "owner@bohre.demo");
  await page.fill("#password", "not-the-password1");
  await page.click("button[type=submit]");
  await expect(page.locator("form p[role=alert]")).toContainText(/incorrect|invalid|wrong/i);
  await expect(page).toHaveURL(/\/login/);
});

test("admin pages require sign-in", async ({ page }) => {
  await page.goto("/admin/billing");
  await expect(page).toHaveURL(/\/login/);
});

test("staff cannot open owner-only pages or exports", async ({ page }) => {
  await login(page, "staff@bohre.demo");
  await page.goto("/admin/backup");
  await expect(page.locator("h1")).not.toHaveText("Backup & import");
  const res = await page.request.get("/api/export/finance?format=xlsx");
  expect(res.status()).toBe(403);
});
