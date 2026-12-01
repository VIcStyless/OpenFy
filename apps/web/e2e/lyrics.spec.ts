import { expect, test } from "@playwright/test";
import { elapsed, expectPlaying } from "./helpers";

// Timed lyrics: the current line follows the music, and tapping a line seeks there. Uses lyrics
// set by an administrator so the test doesn't depend on an external lyrics service.
test("timed lyrics follow playback and seek on tap", async ({ page, request, baseURL }) => {
  test.skip(!!process.env.E2E_BASE_URL, "Edits a demo track; local stack only");
  const H = { Origin: baseURL! };
  expect((await request.post("/api/v1/auth/login", { headers: H, data: { identifier: "admin", password: "openfy-admin-2026" } })).ok()).toBeTruthy();
  const { album } = await (await request.get("/api/v1/albums/neon-tidal-coastline-arcade")).json();
  const track = album.tracks[0];
  const lrc = "[ar:OpenFy]\n[00:00.00]First line of the song\n[00:02.50]Second line arrives\n[00:05.00]Third line here\n[00:30.00]Line at thirty seconds";
  expect((await request.patch(`/api/v1/admin/tracks/${track.id}`, { headers: H, data: { lyrics: lrc } })).ok()).toBeTruthy();
  try {
    await page.goto("/album/neon-tidal-coastline-arcade");
    await expect(page.getByRole("heading", { name: album.title })).toBeVisible();
    await page.getByRole("button", { name: "Play", exact: true }).first().click();
    await expectPlaying(page);
    await page.getByRole("button", { name: "Lyrics", exact: true }).first().click();
    const panel = page.locator("aside").filter({ has: page.getByRole("heading", { name: "Lyrics" }) });
    await expect(panel.getByText("Lyrics provided by the artist")).toBeVisible();
    // The highlighted line moves forward with the music.
    await expect(panel.locator("button[aria-current=true]")).toHaveText(/Third line here|Second line arrives/, { timeout: 15_000 });
    // Tapping a line seeks to it.
    await panel.getByRole("button", { name: "Line at thirty seconds" }).click();
    await expect.poll(() => elapsed(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(30);
    await expect(panel.locator("button[aria-current=true]")).toHaveText("Line at thirty seconds");
  } finally {
    await request.patch(`/api/v1/admin/tracks/${track.id}`, { headers: H, data: { lyrics: null } });
  }
});
