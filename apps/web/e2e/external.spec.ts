// YouTube / SoundCloud through the official embedded players. Needs internet access to
// youtube.com and soundcloud.com; set E2E_SKIP_EXTERNAL=1 to skip in offline environments.
import { expect, test } from "@playwright/test";
import { collectPageErrors, elapsed, expectPlaying, login, setAudius } from "./helpers";

test.skip(!!process.env.E2E_SKIP_EXTERNAL, "external providers disabled");

const YT = "https://www.youtube.com/watch?v=jNQXAC9IVRw"; // "Me at the zoo"
const SC = "https://soundcloud.com/forss/flickermood"; // SoundCloud's long-standing demo track

test("play YouTube and SoundCloud links in the queue, save them, switch back to the audio engine", async ({ page }) => {
  const errors = collectPageErrors(page);
  await login(page);
  await page.goto("/sources");
  await expect(page.getByRole("heading", { name: "YouTube & SoundCloud" })).toBeVisible();

  // YouTube
  await page.fill("input[name=external-url]", YT);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("button", { name: "Play Me at the zoo" })).toBeVisible();
  await page.getByRole("button", { name: "Play Me at the zoo" }).click();
  const dock = page.getByRole("complementary", { name: "YouTube player" });
  await expect(dock).toBeVisible();
  await expect(dock.locator("iframe[src*='youtube-nocookie.com']")).toBeVisible();
  await expectPlaying(page);

  // Player controls drive the embed: pause stops the clock.
  await page.getByRole("button", { name: "Pause", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Play", exact: true }).first()).toBeVisible();
  const paused = await elapsed(page);
  await page.waitForTimeout(1500);
  expect(await elapsed(page)).toBe(paused);

  // SoundCloud
  await page.fill("input[name=external-url]", SC);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Play Flickermood" }).click();
  await expect(page.getByRole("complementary", { name: "SoundCloud player" })).toBeVisible();
  await expectPlaying(page);

  // Save, survive a reload, remove.
  // "Just added" lists the newest item first.
  await page.getByRole("button", { name: "Save to your library" }).first().click();
  await expect(page.getByText('Saved "Flickermood"')).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Remove Flickermood" })).toBeVisible();
  await page.getByRole("button", { name: "Remove Flickermood" }).click();
  await expect(page.getByRole("button", { name: "Remove Flickermood" })).toHaveCount(0);

  // Back to the OpenFy audio engine (an Audius track from the world catalog): the dock hides.
  await setAudius(page, true);
  await page.goto("/world/genre/all");
  await page.locator("[role=listitem] button[aria-label^='Play ']").first().click();
  await expect(page.getByRole("complementary", { name: /player$/ })).toHaveCount(0);
  await expectPlaying(page);
  await setAudius(page, null);
  // e.g. commands sent to YouTube's player before it was ready ("pauseVideo is not a function").
  expect(errors).toEqual([]);
});

test("switching away from a YouTube song while its player is still loading leaves YouTube paused", async ({ page }) => {
  const errors = collectPageErrors(page);
  await login(page);
  await page.goto("/sources");
  for (const url of [YT, SC]) {
    await page.fill("input[name=external-url]", url);
    await page.getByRole("button", { name: "Add", exact: true }).click();
  }
  await expect(page.getByRole("button", { name: "Play Flickermood" })).toBeVisible();
  await page.getByRole("button", { name: "Play Me at the zoo" }).click();
  // Straight away, before YouTube's player is ready to take commands.
  await page.getByRole("button", { name: "Play Flickermood" }).click();
  await expect(page.getByRole("complementary", { name: "SoundCloud player" })).toBeVisible();
  await expectPlaying(page);
  await expect(page.locator("iframe[src*='youtube-nocookie.com']")).toHaveCount(1);
  await page.waitForTimeout(5000); // time for YouTube to get ready (and, before the fix, autoplay behind SoundCloud)
  const yt = page.frames().find((f) => f.url().includes("youtube-nocookie.com/embed"));
  expect(yt).toBeTruthy();
  expect(await yt!.evaluate(() => document.querySelector("video")?.paused ?? true)).toBe(true);
  expect(errors).toEqual([]);
});
