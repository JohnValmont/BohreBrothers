import { devices, expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

// Layout guards for phones and laptops: no page may scroll sideways (wide tables scroll inside their card),
// and on phones form fields use 16 px text so iPhone Safari does not zoom the page when one is tapped.

const PAGES = ["/admin", "/admin/billing", "/admin/billing/new", "/admin/customers", "/admin/emi", "/admin/inventory", "/admin/suppliers", "/admin/service", "/admin/audit"];

async function sidewaysScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
}

test("laptop width: no admin page scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await login(page);
  // An EMI plan page was one of the offenders, so include the first one listed.
  await page.goto("/admin/emi");
  const plan = await page.locator('main a[href^="/admin/emi/"]').first().getAttribute("href");
  for (const path of [...PAGES, ...(plan ? [plan] : [])]) {
    await page.goto(path);
    await expect(page.locator("main h1")).toBeVisible();
    expect(await sidewaysScroll(page), path).toBeLessThanOrEqual(0);
  }
});

test.describe("phone", () => {
  const { viewport, deviceScaleFactor, isMobile, hasTouch, userAgent } = devices["iPhone 13"];
  test.use({ viewport, deviceScaleFactor, isMobile, hasTouch, userAgent });

  test("no page scrolls sideways and form fields are 16 px", async ({ page }) => {
    await login(page);
    for (const path of ["/en", ...PAGES]) {
      await page.goto(path);
      await expect(page.locator("h1").first()).toBeVisible();
      expect(await sidewaysScroll(page), path).toBeLessThanOrEqual(0);
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".field-input")]
          .filter((el) => el.offsetParent && parseFloat(getComputedStyle(el).fontSize) < 16)
          .map((el) => el.getAttribute("name") ?? el.id),
      );
      expect(small, `${path}: fields under 16 px`).toEqual([]);
    }
  });
});
