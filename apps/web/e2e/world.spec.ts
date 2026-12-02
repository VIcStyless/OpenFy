// World catalog: YouTube Music by default, Audius when switched on in Settings. Needs internet
// access (YouTube needs YOUTUBE_API_KEY on the server); set E2E_SKIP_EXTERNAL=1 to skip offline.
import { expect, test } from "@playwright/test";
import { expectPlaying, login, setAudius } from "./helpers";

test.skip(!!process.env.E2E_SKIP_EXTERNAL, "external providers disabled");

test("YouTube Music leads the world catalog: country charts, other countries and genre pages", async ({ page }) => {
  const cfg = await (await page.request.get("/api/v1/external")).json();
  test.skip(!cfg.youtube, "server has no YOUTUBE_API_KEY");
  await page.goto("/world");
  await expect(page.getByRole("heading", { name: "Top songs" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Top in / }).first()).toBeVisible();
  await expect(page.getByText("Independent artists · Audius")).toHaveCount(0);

  await page.getByRole("navigation", { name: "Genres" }).getByRole("link", { name: "Reggaeton" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Reggaeton" })).toBeVisible();
  await expect(page.locator("[role=listitem]").first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Genre radio" }).click();
  await expect(page.getByRole("complementary", { name: "YouTube player" })).toBeVisible();
  await expectPlaying(page);
});

test("Audius can be switched on in Settings; its tracks stream through OpenFy's engine", async ({ page }) => {
  await login(page);
  await setAudius(page, null);
  await page.goto("/settings#sources");
  const toggle = page.getByRole("switch", { name: "Audius" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");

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
  await setAudius(page, null);
});

test("save an Audius track to the library", async ({ page }) => {
  await login(page);
  await setAudius(page, true);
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
  await setAudius(page, null);
});
