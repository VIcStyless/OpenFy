import { expect, test } from "@playwright/test";
import { login } from "./helpers";

// Playlist folders, version history with restore, export and import (OpenFy catalog songs so the
// test doesn't depend on external services).
test("playlist folders, version history, export and import", async ({ page }) => {
  test.skip(!!process.env.E2E_BASE_URL, "Creates playlists; local stack only");
  await login(page);
  const origin = new URL(page.url()).origin;
  const H = { Origin: origin };
  const { album } = await (await page.request.get("/api/v1/albums/neon-tidal-coastline-arcade")).json();
  const ids: string[] = album.tracks.map((t: { id: string }) => t.id);
  const name = `Tools ${Date.now().toString(36)}`;
  const { playlist } = await (await page.request.post("/api/v1/playlists", { headers: H, data: { title: name } })).json();
  try {
    expect((await page.request.post(`/api/v1/playlists/${playlist.id}/tracks`, { headers: H, data: { trackIds: ids.slice(0, 3) } })).ok()).toBeTruthy();
    const detail = await (await page.request.get(`/api/v1/playlists/${playlist.id}`)).json();
    const firstEntry = detail.playlist.items[0].entryId;
    expect((await page.request.delete(`/api/v1/playlists/${playlist.id}/tracks?entryId=${firstEntry}`, { headers: H })).ok()).toBeTruthy();

    // Folder → grouped in the sidebar.
    await page.goto(`/playlist/${playlist.id}`);
    await page.getByRole("button", { name: "Edit details" }).click();
    await page.getByLabel("Folder").fill("E2E Folder");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: /E2E Folder/ })).toBeVisible();

    // Version history: original → added 3 → removed 1; restore "Added 3 songs".
    await expect(page.locator("[role=row], [role=listitem]").filter({ hasText: album.tracks[1].title }).first()).toBeVisible();
    await page.getByRole("button", { name: "Edit details" }).locator("xpath=..").getByRole("button", { name: "More options" }).click();
    await page.getByRole("menuitem", { name: "Version history" }).click();
    const dialog = page.getByRole("dialog", { name: "Version history" });
    await expect(dialog.getByText(/^Removed “/)).toBeVisible();
    await expect(dialog.getByText("Original version")).toBeVisible();
    page.once("dialog", (d) => void d.accept());
    await dialog.locator("li").filter({ hasText: "Added 3 songs" }).getByRole("button", { name: "Restore" }).click();
    await expect(page.getByText(/Restored 3 songs/)).toBeVisible();
    const restored = await (await page.request.get(`/api/v1/playlists/${playlist.id}`)).json();
    expect(restored.playlist.items.map((i: { track: { id: string } }) => i.track.id)).toEqual(ids.slice(0, 3));

    // Export: M3U and OpenFy JSON.
    const m3u = await (await page.request.get(`/api/v1/playlists/${playlist.id}/export?format=m3u`)).text();
    expect(m3u.startsWith("#EXTM3U")).toBe(true);
    expect(m3u).toContain(`/api/v1/tracks/${ids[0]}/stream`);
    const json = await (await page.request.get(`/api/v1/playlists/${playlist.id}/export?format=json`)).text();

    // Import the JSON back (exact) and a text list (matched by name).
    const imported = await (await page.request.post("/api/v1/playlists/import", { headers: H, data: { content: json, title: `${name} copy` } })).json();
    expect(imported.added).toBe(3);
    const copy = await (await page.request.get(`/api/v1/playlists/${imported.playlist.id}`)).json();
    expect(copy.playlist.items.map((i: { track: { id: string } }) => i.track.id)).toEqual(ids.slice(0, 3));
    await page.request.delete(`/api/v1/playlists/${imported.playlist.id}`, { headers: H });

    await page.getByRole("button", { name: "Import playlist" }).click();
    const imp = page.getByRole("dialog", { name: "Import a playlist" });
    await imp.getByLabel("Name").fill(`${name} text`);
    await imp.getByLabel("Songs").fill(`${album.artist.name} - ${album.tracks[3].title}\nhttps://open.spotify.com/track/abc`);
    await imp.getByRole("button", { name: "Import" }).click();
    await expect(imp.getByText(/1 of 2/)).toBeVisible({ timeout: 30_000 });
    await expect(imp.getByText("https://open.spotify.com/track/abc")).toBeVisible();
    await imp.getByRole("button", { name: "Open playlist" }).click();
    await expect(page.getByRole("heading", { name: `${name} text` })).toBeVisible();
    const textId = page.url().split("/playlist/")[1]!.split("?")[0]!;
    await page.request.delete(`/api/v1/playlists/${textId}`, { headers: H });
  } finally {
    await page.request.delete(`/api/v1/playlists/${playlist.id}`, { headers: H });
  }
});
