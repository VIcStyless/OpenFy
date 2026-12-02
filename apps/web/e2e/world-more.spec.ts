// World catalog: mixed playlists, artist follows, radio and stats. Needs internet access to
// api.audius.co; set E2E_SKIP_EXTERNAL=1 to skip offline.
import { expect, test } from "@playwright/test";
import { expectPlaying, login, setAudius } from "./helpers";

test.skip(!!process.env.E2E_SKIP_EXTERNAL, "external providers disabled");
// These flows use Audius (charts, artists, genre radio): switched on for the test account, then back.
test.afterEach(async ({ page }) => { await setAudius(page, null).catch(() => undefined); });

test("add world tracks to a playlist, play it, and see the listen in stats", async ({ page }) => {
  await login(page);
  await setAudius(page, true);
  await page.goto("/world/genre/all");
  const row = page.locator("[role=listitem]").first();
  await expect(row).toBeVisible();
  const title = (await row.locator("button[aria-label^='Play ']").getAttribute("aria-label"))!.replace(/^Play /, "");

  // Row menu → Add to playlist → new playlist
  await row.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: "Add to playlist" }).click();
  const name = `World mix ${Date.now().toString(36)}`;
  await page.getByLabel("New playlist name").fill(name);
  await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
  await expect(page.getByText(`Created "${name}"`)).toBeVisible();

  await page.goto("/playlists");
  await page.getByRole("link", { name }).first().click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  const entry = page.getByRole("row").filter({ hasText: title });
  await expect(entry).toBeVisible();
  await expect(page.getByText("1 songs")).toBeVisible();

  // Play the playlist: the world track streams through the engine.
  await page.getByRole("button", { name: "Play", exact: true }).first().click();
  await expectPlaying(page);
  await page.waitForTimeout(6000);
  // Skipping ends the listen, which is recorded for stats.
  await page.getByRole("button", { name: "Pause", exact: true }).first().click();
  await page.goto("/world/genre/lo-fi");
  await page.locator("[role=listitem] button[aria-label^='Play ']").first().click();
  await expectPlaying(page);
  await expect.poll(async () => {
    const r = await page.request.get("/api/v1/stats?days=1");
    const { stats } = await r.json();
    return stats.topTracks.some((t: { world: { title: string } | null }) => t.world?.title === title);
  }, { timeout: 20_000 }).toBe(true);

  // Duplicate keeps the world entry
  await page.goto("/playlists");
  await page.getByRole("link", { name }).first().click();
  await page.getByRole("button", { name: "More options" }).first().click();
  await page.getByRole("menuitem", { name: "Duplicate to my playlists" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `${name} (copy)` })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: title })).toBeVisible();
});

test("follow an Audius artist, see their new tracks, and start radios", async ({ page }) => {
  await login(page);
  await setAudius(page, true);
  await page.goto("/world?q=deadmau5");
  await page.locator("a[href^='/world/artist/']").filter({ hasText: "deadmau5" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "deadmau5" })).toBeVisible();
  const follow = page.getByRole("button", { name: /^(Follow|Following)$/ });
  if ((await follow.innerText()) === "Follow") await follow.click();
  await expect(page.getByRole("button", { name: "Following" })).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "New from artists you follow" })).toBeVisible();

  await page.goto("/world/genre/house");
  await page.getByRole("button", { name: "Genre radio" }).click();
  await expectPlaying(page);
  await expect(page.getByText("House Radio").first()).toBeVisible();
});
