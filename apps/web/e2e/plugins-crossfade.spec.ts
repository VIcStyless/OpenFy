import { expect, test } from "@playwright/test";
import { expectPlaying } from "./helpers";

test("a sandboxed plugin receives track changes only with the granted permission", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("openfy:plugins", JSON.stringify({ "openfy.now-playing-toast": ["player:read", "ui:notify"] })));
  await page.goto("/explore/genre/lofi");
  await page.getByRole("button", { name: "Play", exact: true }).first().click();
  await expect(page.getByText(/^Now playing: .+ BPM$/)).toBeVisible();
  // The plugin runs in an opaque-origin sandbox iframe.
  const sandbox = await page.locator("iframe[title='plugin:openfy.now-playing-toast']").getAttribute("sandbox");
  expect(sandbox).toBe("allow-scripts");

  // Without ui:notify granted, the plugin cannot show anything.
  await page.evaluate(() => localStorage.setItem("openfy:plugins", JSON.stringify({ "openfy.now-playing-toast": ["player:read"] })));
  await page.reload();
  await page.getByRole("button", { name: "Play", exact: true }).first().click();
  await expectPlaying(page);
  await page.waitForTimeout(1500);
  await expect(page.getByText(/^Now playing: /)).toHaveCount(0);
});

test("crossfade starts the next track before the current one ends", async ({ page }) => {
  await page.goto("/explore/genre/house");
  await page.getByRole("button", { name: "Play", exact: true }).first().click();
  await expectPlaying(page);
  await page.getByRole("button", { name: /Sound: equalizer/ }).click();
  await page.getByLabel("Crossfade seconds").fill("6");
  await page.getByLabel("Equalizer preset").selectOption("bass");
  await page.keyboard.press("Escape");
  const title = await page.locator("a[href='/now-playing']").nth(1).innerText();
  const seek = page.locator("input[aria-label=Seek]").first();
  const max = Number(await seek.getAttribute("max"));
  await seek.fill(String(max - 9));
  await seek.dispatchEvent("pointerup");
  // With a 6 s crossfade the next track takes over ~6 s before the end (well before 9 s elapse).
  await expect(page.locator("a[href='/now-playing']").nth(1)).not.toHaveText(title, { timeout: 8000 });
});
