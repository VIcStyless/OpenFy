import { expect, test } from "@playwright/test";
import { elapsed, expectPlaying } from "./helpers";

test("anonymous visitor can browse and actually play audio, with seek and queue", async ({ page }) => {
  await page.goto("/explore");
  await page.getByRole("link", { name: /^Synthwave/ }).first().click();
  await expect(page.getByRole("heading", { name: "Synthwave" })).toBeVisible();
  await page.getByRole("button", { name: "Play", exact: true }).first().click();
  await expectPlaying(page);

  // Seek via keyboard on the seek bar.
  const seek = page.locator("input[aria-label=Seek]").first();
  await seek.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.up("ArrowRight");
  await expect.poll(() => elapsed(page)).toBeGreaterThan(3);

  // Next track changes the title in the player bar.
  const title = await page.locator("a[href='/now-playing']").nth(1).innerText();
  await page.getByRole("button", { name: "Next", exact: true }).first().click();
  await expect(page.locator("a[href='/now-playing']").nth(1)).not.toHaveText(title);

  // Persistent playback across navigation.
  await page.getByRole("link", { name: "Radio" }).first().click();
  await expect(page.getByRole("heading", { name: "Endless stations" })).toBeVisible();
  await expectPlaying(page);

  // Pause with the keyboard shortcut.
  await page.locator("body").click({ position: { x: 5, y: 450 } });
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Play", exact: true }).first()).toBeVisible();
});

test("now playing page renders visualizer and queue", async ({ page }) => {
  await page.goto("/explore/genre/house");
  await page.getByRole("button", { name: "Play", exact: true }).first().click();
  await expectPlaying(page);
  await page.goto("/now-playing");
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.getByText("Up next")).toBeVisible();
});
