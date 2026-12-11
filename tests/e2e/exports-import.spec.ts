import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("exports are real Excel and PDF files", async ({ page }) => {
  await login(page);
  for (const [url, magic] of [["/api/export/finance?format=xlsx", "PK"], ["/api/export/finance?format=pdf", "%PDF"], ["/api/export/emi?format=xlsx", "PK"], ["/api/export/inventory?format=xlsx&view=sold", "PK"]] as const) {
    const r = await page.request.get(url);
    expect(r.status(), url).toBe(200);
    expect((await r.body()).subarray(0, magic.length).toString()).toBe(magic);
  }
});

test("import refuses a file with a bad row and names the row", async ({ page }) => {
  await login(page);
  await page.goto("/admin/backup");
  await page.setInputFiles("#imp-file", { name: "customers.csv", mimeType: "text/csv", buffer: Buffer.from("name,mobile\nGood Person,9812300001\nBad Phone,123\n") });
  await page.getByRole("button", { name: "Check file" }).click();
  const report = page.getByTestId("import-report");
  await expect(report).toContainText("Row 3");
  await expect(page.getByRole("button", { name: /^Import/ })).toBeDisabled();
});
