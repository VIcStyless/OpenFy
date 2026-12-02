import { expect, test } from "@playwright/test";
import { login } from "./helpers";

// Personal picks and Vibe use the world catalog (YouTube Music, plus Audius when switched on), so
// they work on instances without an OpenFy catalog. Needs internet access, like the world tests.
test("Daily Mix, DNA and Vibe work from world-catalog listening", async ({ page }) => {
  await login(page);
  const mix = page.getByRole("heading", { name: /^(Your Daily Mix|Start here)$/ });
  await expect(mix).toBeVisible({ timeout: 45_000 });
  const section = page.locator("section").filter({ has: mix });
  await expect(section.locator("[role=listitem]").first()).toBeVisible();

  await page.goto("/ai");
  await expect(page.getByRole("heading", { name: "Your Musical DNA" })).toBeVisible();
  await page.getByRole("tab", { name: "Describe a vibe" }).click();
  await page.fill("input[aria-label='Describe a vibe']", "chill lofi para estudiar");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.getByText(/^YouTube Music( and Audius)?$/)).toBeVisible({ timeout: 45_000 });
  const first = page.locator("[role=listitem]").first();
  await expect(first).toBeVisible();
  await first.getByRole("button", { name: /^Play / }).click();
  await expect(page.getByRole("button", { name: /^(Pause|Pause song)$/ }).first()).toBeVisible({ timeout: 20_000 });
});
