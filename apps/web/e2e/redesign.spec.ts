import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { expectPlaying, login } from "./helpers";

// The redesign: provider rules and SoundCloud's fallback, universal search, Discover, the home
// page, playlists, local files (file info, imported lyrics), custom mods, room invitations,
// statistics and the recap card.

const YT = "https://www.youtube.com/watch?v=jNQXAC9IVRw"; // "Me at the zoo"
const SC = "https://soundcloud.com/forss/flickermood"; // SoundCloud's long-standing demo track

const demoFile = () => {
  const dir = join(__dirname, "../../../storage/audio/demo");
  return join(dir, readdirSync(dir).find((f) => f.startsWith("mirela-sol--cafe"))!);
};
async function importLocal(page: Page) {
  await page.goto("/local");
  await page.locator("input[type=file][multiple][accept]").setInputFiles(demoFile());
  await expect(page.getByText("Café con Lluvia").first()).toBeVisible();
}
const origin = (page: Page) => new URL(page.url()).origin;

test("every source declares its rules; SoundCloud without credentials falls back honestly", async ({ page, request }) => {
  const anon = await (await request.get("/api/v1/providers")).json();
  expect(anon.providers.map((p: { id: string }) => p.id).sort()).toEqual(["audius", "catalog", "local", "soundcloud", "youtube"]);
  const sc = anon.providers.find((p: { id: string }) => p.id === "soundcloud");
  expect(sc).toMatchObject({ playback: "embed", rules: { mixWithOtherSources: false, audioProcessing: false, serverCache: "session" } });
  expect(anon.providers.find((p: { id: string }) => p.id === "local").rules.serverCache).toBe("never");
  test.skip(sc.configured, "this server has SoundCloud API credentials");

  await login(page);
  const res = await page.request.get("/api/v1/soundcloud/search?q=phonk");
  expect(res.status()).toBe(501);
  expect((await res.json()).error.code).toBe("not_configured");
  await page.goto("/soundcloud");
  await expect(page.getByText("SoundCloud search isn't set up on this server")).toBeVisible();
  await expect(page.getByRole("link", { name: "Powered by SoundCloud" }).first()).toHaveAttribute("href", "https://soundcloud.com");
  await page.goto("/search?q=hardtekk&tab=soundcloud");
  const link = page.getByRole("link", { name: /Search “hardtekk” on SoundCloud/ });
  await expect(link).toHaveAttribute("href", "https://soundcloud.com/search?q=hardtekk");
  await expect(link).toHaveAttribute("target", "_blank");
});

test("SoundCloud songs play in a session of their own", async ({ page }) => {
  await login(page);
  await page.goto("/sources");
  for (const url of [YT, SC]) {
    await page.fill("input[name=external-url]", url);
    await page.getByRole("button", { name: "Add", exact: true }).click();
  }
  await expect(page.getByRole("button", { name: "Play Flickermood" })).toBeVisible();
  await page.getByRole("button", { name: "Play Me at the zoo" }).click();
  await expect(page.getByRole("complementary", { name: "YouTube player" })).toBeVisible();
  // "Just added" lists the newest first: Flickermood's "Add to queue" is refused, with the reason.
  await page.getByRole("button", { name: "Add to queue" }).first().click();
  await expect(page.getByText(/SoundCloud songs can't join a queue with other sources/)).toBeVisible();
  // Playing it starts a SoundCloud-only session in SoundCloud's own player.
  await page.getByRole("button", { name: "Play Flickermood" }).click();
  await expect(page.getByText(/SoundCloud songs play in a session of their own/)).toBeVisible();
  await expect(page.getByRole("complementary", { name: "SoundCloud player" })).toBeVisible();
  await expectPlaying(page);
});

test("universal search: local files tab, then songs with filters and sorting", async ({ page }) => {
  await login(page);
  await importLocal(page);
  await page.goto("/search?q=lluvia&tab=local");
  await expect(page.getByRole("tab", { name: /Local files/ })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Play Café con Lluvia" }).first().click();
  await expectPlaying(page);
  await page.getByRole("tab", { name: "Songs" }).click();
  await expect(page).toHaveURL(/tab=tracks/);
  await expect(page.getByRole("button", { name: "All sources" })).toBeVisible();
  await page.getByLabel("Sort").selectOption("title");
  await page.getByLabel("Length").selectOption("short");
  await expect(page.getByRole("tab", { name: "Songs" })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/q=lluvia/);
});

test("Discover: underground scenes from real providers", async ({ page }) => {
  await login(page);
  await page.goto("/discover");
  await expect(page.getByRole("heading", { name: "Off the charts." })).toBeVisible();
  await page.getByRole("link", { name: /^Phonk/ }).first().click();
  await expect(page).toHaveURL(/\/discover\/phonk$/);
  await expect(page.getByRole("heading", { level: 1, name: "Phonk" })).toBeVisible();
  const ext = await (await page.request.get("/api/v1/external")).json();
  if (ext.youtube) await expect(page.getByRole("heading", { name: "Popular on YouTube Music" })).toBeVisible({ timeout: 30_000 });
});

test("home: recently played across sources and continue listening", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("heading", { name: "Explore by genre" })).toBeVisible();
  const home = await (await page.request.get("/api/v1/world/home?region=US&audius=0")).json();
  test.skip(!home.youtubeChart?.length, "no YouTube chart on this server");
  await page.getByRole("button", { name: /Play the chart/ }).click();
  await expectPlaying(page);
  await page.waitForTimeout(7000);
  await page.goto("/"); // leaving the page reports the listen
  await expect(page.getByText("Continue listening")).toBeVisible();
  await expect.poll(async () => (await (await page.request.get("/api/v1/history/recent?limit=5")).json()).items.some((i: { kind: string }) => i.kind === "world"), { timeout: 15_000 }).toBe(true);
  await expect(page.getByRole("heading", { name: "Recently played" })).toBeVisible();
});

test("playlists: pin, find, custom cover and recommendations", async ({ page }) => {
  await login(page);
  const { items } = await (await page.request.get("/api/v1/playlists")).json();
  const pl = items.find((p: { title: string }) => p.title === "Run Club");
  test.skip(!pl, "the demo playlist isn't on this server");
  await page.goto(`/playlist/${pl.id}`);
  await page.getByRole("button", { name: "Pin playlist" }).click();
  await expect(page.getByRole("button", { name: "Unpin playlist" })).toBeVisible();
  await page.getByLabel("Find in this playlist").fill("arcade");
  await expect(page.getByText("Arcade Horizon").first()).toBeVisible();
  await expect(page.getByText("Pixel Sunrise")).toHaveCount(0);
  await page.getByLabel("Find in this playlist").fill("");
  await expect(page.getByRole("heading", { name: "Songs that fit this playlist" })).toBeVisible();

  await page.getByRole("button", { name: "Edit details" }).click();
  await page.getByLabel("Upload a cover image").setInputFiles(join(__dirname, "../public/icon-192.png"));
  await expect(page.getByText("Cover updated")).toBeVisible();
  const after = await (await page.request.get(`/api/v1/playlists/${pl.id}`)).json();
  expect(after.playlist.coverUrl).toMatch(/^\/api\/v1\/media\/covers\/playlists\//);
  expect((await page.request.get(after.playlist.coverUrl)).status()).toBe(200);

  await page.goto("/playlists");
  await expect(page.getByRole("heading", { name: "Pinned" })).toBeVisible();
  await page.getByLabel("Find a playlist").fill("run club");
  await expect(page.getByText(/^1 of \d+$/)).toBeVisible();

  // Clean up: generated cover, nothing pinned.
  expect((await page.request.delete(`/api/v1/playlists/${pl.id}/cover`, { headers: { Origin: origin(page) } })).ok()).toBe(true);
  expect((await page.request.patch("/api/v1/me/settings", { data: { pinnedPlaylists: [] }, headers: { Origin: origin(page) } })).ok()).toBe(true);
});

test("local files: file info, imported .lrc lyrics and a custom display", async ({ page }) => {
  await login(page);
  await importLocal(page);
  const row = page.locator("div.group").filter({ hasText: "Café con Lluvia" }).first();
  await row.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: "File info" }).click();
  await expect(page.getByRole("dialog", { name: "File info" })).toContainText("Fingerprint");
  await page.keyboard.press("Escape");

  await row.getByRole("button", { name: "More options" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Add lyrics (.lrc or text)…" }).click();
  await (await chooser).setFiles({ name: "cafe.lrc", mimeType: "text/plain", buffer: Buffer.from("[00:00.20]Lluvia sobre el café\n[00:05.00]Second line\n") });
  await expect(page.getByText("Synced lyrics added to “Café con Lluvia”")).toBeVisible();

  await page.getByRole("button", { name: "Play Café con Lluvia" }).click();
  await expectPlaying(page);
  await page.getByRole("button", { name: "Lyrics", exact: true }).first().click();
  await expect(page.getByText("Lluvia sobre el café").first()).toBeVisible();

  // Custom mods: change the title for this device only; the original stays visible on hover.
  await page.locator('a[href="/now-playing"]').filter({ hasText: "Café con Lluvia" }).first().click();
  await page.getByRole("button", { name: "Customize how this song looks" }).click();
  await page.getByRole("dialog").getByLabel("Title").fill("My Rainy Café");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "My Rainy Café" })).toBeVisible();
  await expect(page.getByLabel(/Edited by you; original title Café con Lluvia/).first()).toBeVisible();
  await page.getByRole("button", { name: "Customize how this song looks" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Café con Lluvia" })).toBeVisible();
});

test("rooms: invite with a QR code", async ({ page }) => {
  await login(page);
  await page.goto("/community#rooms");
  await page.getByRole("button", { name: "Start a room" }).click();
  await page.getByLabel("Room name").fill(`QR room ${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Create room" }).click();
  await page.waitForURL(/\/rooms\/[A-Z0-9]{6}$/);
  const code = page.url().split("/").pop()!;
  await page.getByRole("button", { name: "Invite" }).click();
  await expect(page.getByRole("img", { name: /QR code linking to the room/ })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Invite friends" })).toContainText(code);
  await page.keyboard.press("Escape");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Close room" }).click();
  await page.waitForURL(/community/);
});

test("statistics timeline and a downloadable recap card", async ({ page }) => {
  await login(page);
  await page.goto("/stats");
  await expect(page.getByRole("heading", { name: "Your timeline" })).toBeVisible({ timeout: 30_000 });
  const timeline = await (await page.request.get("/api/v1/stats/timeline?months=3")).json();
  expect(timeline.months).toHaveLength(3);
  await page.goto("/wrapped");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Recap card" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^openfy-month-recap\.png$/);
});
