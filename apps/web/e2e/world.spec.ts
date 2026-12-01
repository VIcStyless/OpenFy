// World catalog (Audius + optional YouTube charts). Needs internet access to api.audius.co;
// set E2E_SKIP_EXTERNAL=1 to skip in offline environments.
import { expect, test } from "@playwright/test";
import { expectPlaying, login } from "./helpers";

test.skip(!!process.env.E2E_SKIP_EXTERNAL, "external providers disabled");

test("browse, search and stream the world catalog through the OpenFy engine", async ({ page }) => {
  await page.goto("/world");
  await expect(page.getByRole("heading", { name: "Trending this week" })).toBeVisible();

  // Audius tracks stream through OpenFy's own engine: no embedded player appears.
  await page.goto("/world/genre/all");
  await page.locator("[role=listitem] button[aria-label^='Play ']").first().click();
  await expectPlaying(page);
  await expect(page.getByRole("complementary", { name: /player$/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Pause", exact: true }).first().click();

  // Genre chart
  await page.goto("/world");
  await page.getByRole("navigation", { name: "Genres" }).getByRole("link", { name: "Lo-Fi" }).click();
  await expect(page.getByRole("heading", { name: "Lo-Fi" })).toBeVisible();
  await page.getByRole("tab", { name: "This month" }).click();
  await expect(page.locator("[role=listitem]").first()).toBeVisible();

  // Search → artist page → back to a playlist
  await page.goto("/world?q=deadmau5");
  await expect(page.getByRole("heading", { name: "Artists", exact: true })).toBeVisible();
  await page.locator("a[href^='/world/artist/']").filter({ hasText: "deadmau5" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "deadmau5" })).toBeVisible();
  await expect(page.locator("[role=listitem]").first()).toBeVisible();

  await page.goto("/world");
  await page.locator("a[href^='/world/playlist/']").first().click();
  await page.waitForURL(/\/world\/playlist\//);
  await expect(page.locator("header").getByText(/^(Playlist|Album) · Audius$/)).toBeVisible();
  await page.getByRole("button", { name: "Shuffle", exact: true }).click();
  await expectPlaying(page);
});

test("save an Audius track to the library", async ({ page }) => {
  await login(page);
  await page.goto("/world/genre/all");
  const row = page.locator("[role=listitem]").first();
  await expect(row).toBeVisible();
  const title = (await row.locator("button[aria-label^='Play ']").getAttribute("aria-label"))!.replace(/^Play /, "");
  const save = row.getByRole("button", { name: /Save to your library|Saved to your library/ });
  if ((await save.getAttribute("aria-label")) === "Save to your library") {
    await save.click();
    await expect(row.getByRole("button", { name: "Saved to your library" })).toBeVisible();
  }
  await page.goto("/sources");
  const remove = page.getByRole("button", { name: `Remove ${title}` });
  await expect(remove).toBeVisible();
  await page.getByRole("button", { name: `Play ${title}` }).click();
  await expectPlaying(page);
  await remove.click();
  await expect(remove).toHaveCount(0);
});
