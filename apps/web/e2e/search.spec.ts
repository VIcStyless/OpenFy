import { expect, test } from "@playwright/test";

// Typing in the search box searches OpenFy and Audius live but YouTube (100 quota units per
// search) only once the query settles; settled queries become recent searches on this device.
test("search-as-you-type spares YouTube quota and remembers recent searches", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/search");
  const ytQueries: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/v1/world/search") && r.url().includes("audius=0")) ytQueries.push(new URL(r.url()).searchParams.get("q") ?? ""); });
  const box = page.locator("#global-search");
  await box.click();
  await box.pressSequentially("night drive", { delay: 120 });
  await expect(page).toHaveURL(/q=night\+drive|q=night%20drive/);
  await page.waitForTimeout(2500);
  expect(ytQueries).toEqual(["night drive"]);

  await box.fill("");
  await expect(page.getByRole("heading", { name: "Recent searches" })).toBeVisible();
  await expect(page.getByRole("link", { name: "night drive" })).toBeVisible();
  await page.getByRole("button", { name: "Remove “night drive” from recent searches" }).click();
  await expect(page.getByRole("heading", { name: "Recent searches" })).toHaveCount(0);
});
