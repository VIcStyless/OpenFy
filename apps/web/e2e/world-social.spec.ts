// World catalog in Rooms and Battles, and the YouTube Music player. Needs internet access
// (Audius; YouTube needs YOUTUBE_API_KEY on the server). E2E_SKIP_EXTERNAL=1 skips offline.
import { expect, test } from "@playwright/test";
import { collectPageErrors, expectPlaying, login } from "./helpers";

test.skip(!!process.env.E2E_SKIP_EXTERNAL, "external providers disabled");

test("a listening room plays a world-catalog song", async ({ page }) => {
  const errors = collectPageErrors(page);
  await login(page);
  await page.goto("/community#rooms");
  await page.getByRole("button", { name: "Start a room" }).click();
  await page.getByLabel("Room name").fill(`World room ${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Create room" }).click();
  await page.waitForURL(/\/rooms\/[A-Z0-9]{6}$/);

  await page.getByLabel("Search songs to add to room").fill("deadmau5");
  const first = page.getByRole("button").filter({ has: page.locator("img") }).filter({ hasText: /deadmau5/i }).first();
  await expect(first).toBeVisible();
  const title = (await first.locator("span span").first().innerText()).trim();
  await first.click();
  await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
  await expectPlaying(page);

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Close room" }).click();
  await page.waitForURL(/community/);
  expect(errors).toEqual([]); // the room's sync used to seek YouTube's player before it was ready
});

test("start a battle between two world-catalog songs and vote", async ({ page }) => {
  await login(page);
  await page.goto("/community#battles");
  await page.getByRole("button", { name: "Start a battle" }).click();
  const question = `World battle ${Date.now().toString(36)}`;
  await page.getByLabel("Question").fill(question);
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Track A").fill("lofi");
  await dialog.getByRole("button").filter({ has: page.locator("img") }).first().click();
  await dialog.getByLabel("Track B").fill("deadmau5");
  await dialog.getByRole("button").filter({ has: page.locator("img") }).filter({ hasText: /deadmau5/i }).first().click();
  await dialog.getByRole("button", { name: /Start battle/ }).click();
  const card = page.locator("div.hairline.rounded-3xl").filter({ has: page.getByRole("heading", { name: question }) });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Vote" }).first().click();
  await expect(card.getByRole("button", { name: "Your pick" })).toBeVisible();
});

test("YouTube Music songs play in OpenFy's player, with the video as the artwork on Now Playing", async ({ page }) => {
  const cfg = await (await page.request.get("/api/v1/external")).json();
  test.skip(!cfg.youtubeSearch, "server has no YOUTUBE_API_KEY");
  await page.goto("/world");
  await expect(page.getByRole("heading", { name: "Top songs" })).toBeVisible();
  await page.locator("[role=listitem] button[aria-label^='Play ']").first().click();
  const dock = page.getByRole("complementary", { name: "YouTube player" });
  await expect(dock).toBeVisible();
  // As small as YouTube allows (at least 200 × 200), without YouTube's own controls: OpenFy's
  // player bar controls it.
  await expect(dock.locator("iframe[src*='controls=0']")).toBeAttached();
  await expect.poll(async () => (await dock.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(200);
  expect((await dock.boundingBox())!.width).toBeGreaterThanOrEqual(200);
  await expectPlaying(page);

  // Square, like cover art.
  const box = (await dock.boundingBox())!;
  expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(2);
  // The song title in the player bar opens Now Playing.
  await page.locator('a[href="/now-playing"]:not([aria-label]):visible').first().click();
  await page.waitForURL(/now-playing/);
  await expect.poll(async () => (await dock.boundingBox())?.width ?? 0, { timeout: 10_000 }).toBeGreaterThan(300);
  const np = (await dock.boundingBox())!;
  expect(Math.abs(np.width - np.height)).toBeLessThanOrEqual(2);
  await expectPlaying(page);

  // The artist links to a YouTube artist page.
  await page.locator("main h1 + p a").first().click();
  await page.waitForURL(/\/world\/youtube\/UC/);
  await expect(page.getByText("Artist on YouTube Music")).toBeVisible();
});
