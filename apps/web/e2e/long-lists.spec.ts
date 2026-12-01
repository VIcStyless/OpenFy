import { expect, test } from "@playwright/test";
import { login } from "./helpers";

// Long lists render only the rows near the viewport, and scrolling brings the rest in.
test("a 198-song playlist renders a window of rows and scrolls to the end", async ({ page }) => {
  test.skip(!!process.env.E2E_BASE_URL, "Creates a playlist; local stack only");
  await login(page);
  const H = { Origin: new URL(page.url()).origin };
  const ids: string[] = [];
  for (const slug of ["neon-tidal-coastline-arcade"]) {
    const { album } = await (await page.request.get(`/api/v1/albums/${slug}`)).json();
    ids.push(...album.tracks.map((t: { id: string }) => t.id));
  }
  const search = await (await page.request.get("/api/v1/search?type=tracks&q=a")).json();
  ids.push(...search.tracks.map((t: { id: string }) => t.id));
  const { playlist } = await (await page.request.post("/api/v1/playlists", { headers: H, data: { title: "Long list" } })).json();
  try {
    const batch = Array.from({ length: 198 }, (_, i) => ids[i % ids.length]!);
    for (let i = 0; i < batch.length; i += 100) expect((await page.request.post(`/api/v1/playlists/${playlist.id}/tracks`, { headers: H, data: { trackIds: batch.slice(i, i + 100) } })).ok()).toBeTruthy();
    await page.goto(`/playlist/${playlist.id}`);
    const table = page.getByRole("table", { name: "Long list" });
    await expect(table).toHaveAttribute("aria-rowcount", "199");
    await expect(table.locator("[role=row]").nth(1)).toBeVisible();
    const rendered = await table.locator("[role=row]").count();
    expect(rendered).toBeLessThan(150);
    await page.evaluate(() => { const m = document.getElementById("main")!; m.scrollTop = m.scrollHeight; });
    await expect(table.getByText("198", { exact: true })).toBeVisible();
  } finally {
    await page.request.delete(`/api/v1/playlists/${playlist.id}`, { headers: H });
  }
});
