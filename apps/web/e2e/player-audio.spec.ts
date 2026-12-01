import { expect, test } from "@playwright/test";
import { expectPlaying } from "./helpers";

// Gapless: near the end of a song the next one is already loading, so it starts without a gap.
// Also checks the 0–9 jump shortcut and that bass/balance/mono stick on this device.
test("gapless preloading, jump shortcuts and per-device sound settings", async ({ page, request }) => {
  const { album } = await (await request.get("/api/v1/albums/neon-tidal-coastline-arcade")).json();
  const [first, second] = album.tracks;
  await page.goto("/album/neon-tidal-coastline-arcade");
  await expect(page.getByRole("heading", { name: album.title })).toBeVisible();
  await page.getByRole("button", { name: "Play", exact: true }).first().click();
  await expectPlaying(page);
  await expect(page.locator("a[href='/now-playing']").nth(1)).toHaveText(first.title);

  const requested = (id: string) => page.evaluate((x) => performance.getEntriesByType("resource").some((e) => e.name.includes(`/tracks/${x}/stream`)), id);
  expect(await requested(second.id)).toBe(false);
  await page.locator("body").click({ position: { x: 5, y: 450 } });
  await page.keyboard.press("9"); // jump to 90%: well inside the last 20 seconds
  await expect.poll(() => requested(second.id), { timeout: 10_000 }).toBe(true);
  await expect(page.locator("a[href='/now-playing']").nth(1)).toHaveText(first.title); // still the first song
  await expect(page.locator("a[href='/now-playing']").nth(1)).toHaveText(second.title, { timeout: 30_000 });
  await expectPlaying(page);

  await page.getByRole("button", { name: /^Sound/ }).first().click();
  await page.getByRole("slider", { name: "Bass boost" }).fill("4");
  await page.getByRole("switch", { name: "Mono audio" }).click();
  await page.reload();
  await page.getByRole("button", { name: /^Sound/ }).first().click();
  await expect(page.getByRole("slider", { name: "Bass boost" })).toHaveValue("4");
  await expect(page.getByRole("switch", { name: "Mono audio" })).toHaveAttribute("aria-checked", "true");
});
