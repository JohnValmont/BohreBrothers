import { expect, type Page } from "@playwright/test";

export const PASSWORD = "Demo@12345";

export async function login(page: Page, email = "owner@bohre.demo") {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await Promise.all([page.waitForURL(/\/admin/), page.click("button[type=submit]")]);
}

/** Collects uncaught page errors so a test can assert the page ran cleanly. */
export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { expectNone: () => expect(errors, errors.join("\n")).toEqual([]) };
}
