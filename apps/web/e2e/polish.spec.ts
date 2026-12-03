import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

// Round 4: the command palette, the taste picker for new listeners, swipe gestures on phones and
// browser error reporting.

/** Opens the palette with the shortcut (retried: right after a page load, React may not be listening yet). */
async function openPalette(page: Page) {
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(palette).toBeHidden(); // not still closing from the previous command
  await expect(async () => {
    if (!(await palette.isVisible())) await page.keyboard.press("Control+k");
    await expect(palette).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });
  return palette;
}

test("command palette: go anywhere and run actions from the keyboard", async ({ page }) => {
  await login(page);
  const palette = await openPalette(page);
  await page.keyboard.type("phonk");
  await expect(palette.getByRole("option", { name: /Phonk/ }).first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/discover\/phonk$/);
  await openPalette(page);
  await page.keyboard.type("settings");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/settings$/);
  // Searching from the palette.
  await page.getByRole("button", { name: "Command palette (Ctrl+K)" }).click();
  await page.keyboard.type("night drive");
  await page.getByRole("option", { name: /Search for “night drive”/ }).click();
  await expect(page).toHaveURL(/\/search\?q=night(%20|\+)drive/);
});

test("a new listener picks genres and the picks seed their mix", async ({ page }) => {
  test.skip(!!process.env.E2E_BASE_URL, "registers an account: local runs only");
  const id = Date.now().toString(36);
  await page.goto("/register");
  await page.fill("input[name=email]", `e2e_${id}@example.com`);
  await page.fill("input[name=username]", `e2e_${id}`);
  await page.fill("input[name=displayName]", "New Listener");
  await page.fill("input[name=password]", "correct-horse-battery");
  await page.click("button[type=submit]");
  await page.waitForURL("/");
  await expect(page.getByRole("heading", { name: "What do you like to listen to?" })).toBeVisible();
  await page.getByRole("button", { name: "Latin", exact: true }).click();
  await page.getByRole("button", { name: "Phonk", exact: true }).click();
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page.getByText("Saved — your picks now start from these genres")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What do you like to listen to?" })).toHaveCount(0);
  const me = await (await page.request.get("/api/v1/me")).json();
  expect(me.user.settings.favoriteGenres).toEqual(["latin", "phonk"]);
  const ext = await (await page.request.get("/api/v1/external")).json();
  if (ext.youtube) {
    await expect.poll(async () => {
      const fy = await (await page.request.get("/api/v1/recommendations/for-you?region=US&audius=0")).json();
      return fy.daily.some((d: { reason: string }) => /^Because you picked (Latin|Phonk)$/.test(d.reason));
    }, { timeout: 60_000 }).toBe(true);
  }
  await page.goto("/settings#taste");
  await expect(page.getByRole("button", { name: "Latin", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("phones: swipe the mini player to change songs", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  const home = await (await page.request.get("/api/v1/world/home?region=US&audius=0")).json();
  test.skip(!home.youtubeChart?.length, "no YouTube chart on this server");
  await page.getByRole("button", { name: /Play the chart/ }).click();
  const mini = page.getByRole("button", { name: /^Open now playing:/ });
  await expect(mini).toBeVisible();
  const title = () => mini.locator("span.font-semibold").first().innerText();
  const before = await title();
  const box = (await mini.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width - 20, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width - 20 - i * 18, y);
  await page.mouse.up();
  await expect.poll(title).not.toBe(before);
});

test("browser error reports: same-origin ones accepted, cross-origin and malformed ones refused", async ({ page, request }) => {
  await page.goto("/");
  const origin = new URL(page.url()).origin;
  if (!process.env.E2E_BASE_URL) {
    // Stores an entry in the admin error log: local runs only, so live instances keep a clean log.
    const ok = await request.post("/api/v1/client-errors", { data: { message: "TypeError: e2e probe", path: "/search?q=private", kind: "error" }, headers: { Origin: origin } });
    expect(ok.status()).toBe(204);
  }
  const cross = await request.post("/api/v1/client-errors", { data: { message: "x", path: "/", kind: "error" }, headers: { Origin: "https://evil.example" } });
  expect(cross.status()).toBe(403);
  const bad = await request.post("/api/v1/client-errors", { data: { message: "", path: "/", kind: "nope" }, headers: { Origin: origin } });
  expect(bad.status()).toBe(422);
});

test("a private session records no world-catalog listens, even from a tab that hasn't noticed it", async ({ page }) => {
  test.skip(!!process.env.E2E_BASE_URL, "registers an account: local runs only");
  const id = Date.now().toString(36);
  await page.goto("/register");
  await page.fill("input[name=email]", `e2e_${id}@example.com`);
  await page.fill("input[name=username]", `e2e_${id}`);
  await page.fill("input[name=displayName]", "Private Listener");
  await page.fill("input[name=password]", "correct-horse-battery");
  await page.click("button[type=submit]");
  await page.waitForURL("/");
  const origin = new URL(page.url()).origin;
  const patch = await page.request.patch("/api/v1/me/settings", { data: { privateSession: true }, headers: { Origin: origin } });
  expect(patch.ok()).toBe(true);
  // What a stale tab would still send: the server must not store it.
  const r = await page.request.post("/api/v1/world/plays", { data: { provider: "youtube", id: "dQw4w9WgXcQ", msPlayed: 60_000, completed: false, skipped: false, source: "e2e" }, headers: { Origin: origin } });
  expect(r.ok()).toBe(true);
  expect(await r.json()).toMatchObject({ recorded: false, reason: "private_session" });
});
