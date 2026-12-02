import { expect, test } from "@playwright/test";
import { expectPlaying, login } from "./helpers";

// SoundCloud with API credentials, against the local stand-in of SoundCloud's API
// (e2e/support/soundcloud-mock.mjs). Runs only when the server is started with SOUNDCLOUD_* pointing
// at it; otherwise skipped (see docs/PROVIDERS.md → Testing).
const MOCK = process.env.SOUNDCLOUD_MOCK_URL ?? "http://127.0.0.1:4810";
type Entry = { at: string; grant?: string; basic?: boolean; bodySecret?: boolean; pkce?: boolean; redirectMatches?: boolean; path?: string; query?: Record<string, string>; kind?: string | null; method?: string; params?: Record<string, string> };

test("SoundCloud search, scenes, playback in the official widget, and Connect with PKCE", async ({ page, request }) => {
  const prov = await (await request.get("/api/v1/providers")).json();
  const mockUp = await request.get(`${MOCK}/__reset`).then((r) => r.ok(), () => false);
  test.skip(!prov.soundcloud.search || !mockUp, "needs the server configured against the SoundCloud stand-in");
  const mockLog = async () => (await (await request.get(`${MOCK}/__log`)).json()) as Entry[];

  await login(page);
  // Search: results with attribution, honest access labels, and SoundCloud's own pagination.
  await page.goto("/soundcloud?q=flicker");
  await expect(page.getByRole("button", { name: "Play Flickermood" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Powered by SoundCloud" }).first()).toBeVisible();
  await expect(page.getByText("Preview", { exact: true })).toBeVisible();
  await expect(page.getByText("SoundCloud only")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Flickermood on SoundCloud" })).toHaveAttribute("href", "https://soundcloud.com/forss/flickermood");
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByText("Page Two Song")).toBeVisible();
  let log = await mockLog();
  const token = log.find((e) => e.at === "token" && e.grant === "client_credentials");
  expect(token).toMatchObject({ basic: true, bodySecret: false });
  const search = log.find((e) => e.at === "api" && e.path === "/tracks" && e.query?.q === "flicker");
  expect(search?.query).toMatchObject({ access: "playable,preview", linked_partitioning: "true" });
  expect(search?.kind).toBe("app");

  // Playback: SoundCloud's official widget, in a SoundCloud-only session.
  await page.getByRole("button", { name: "Play Flickermood" }).click();
  await expect(page.getByRole("complementary", { name: "SoundCloud player" })).toBeVisible();
  await expectPlaying(page);

  // Scenes ask for the last 30 days through the documented created_at filter.
  await page.goto("/soundcloud?scene=phonk");
  await expect(page.getByRole("button", { name: "Play Second Wind" })).toBeVisible();
  log = await mockLog();
  const scene = log.find((e) => e.at === "api" && e.path === "/tracks" && e.query?.q === "phonk");
  expect(scene?.query?.["created_at[from]"]).toMatch(/^\d{4}-\d{2}-\d{2} 00:00:00$/);

  // Connect: authorization code + PKCE, then the listener's likes, fetched live.
  await page.getByRole("link", { name: "Connect SoundCloud" }).click();
  await page.waitForURL(/\/soundcloud(\?|$)/);
  await expect(page.getByText("SoundCloud connected")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Your SoundCloud · openfy-tester/ })).toBeVisible();
  log = await mockLog();
  const authorize = log.find((e) => e.at === "authorize");
  expect(authorize?.params).toMatchObject({ client_id: "test-client", response_type: "code", code_challenge_method: "S256" });
  expect(log.find((e) => e.at === "token" && e.grant === "authorization_code")).toMatchObject({ pkce: true, redirectMatches: true });
  expect(log.some((e) => e.at === "api" && e.path === "/me/likes/tracks" && e.kind === "user")).toBe(true);

  // Disconnect revokes at SoundCloud and forgets the tokens.
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByText("Disconnected. OpenFy deleted your SoundCloud tokens.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Connect SoundCloud" })).toBeVisible();
  log = await mockLog();
  expect(log.some((e) => e.at === "api" && e.path === "/disconnect" && e.method === "POST")).toBe(true);
  expect((await (await page.request.get("/api/v1/providers")).json()).soundcloud.connected).toBe(false);
});
