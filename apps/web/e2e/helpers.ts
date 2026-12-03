import { expect, type Page } from "@playwright/test";

export async function login(page: Page, identifier = process.env.E2E_USER ?? "demo", password = process.env.E2E_PASSWORD ?? "openfy-demo-2026") {
  await page.goto("/login");
  await page.fill("input[name=identifier]", identifier);
  await page.fill("input[name=password]", password);
  await page.click("button[type=submit]");
  await page.waitForURL("/");
}

/** Collects errors thrown and not caught in the page, to assert there were none. */
export function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

/** Reads the elapsed-time label of the desktop seek bar, in seconds. */
export async function elapsed(page: Page): Promise<number> {
  const txt = await page.locator("input[aria-label=Seek]").first().locator("xpath=preceding-sibling::span[1]").innerText();
  const [m, s] = txt.split(":").map(Number);
  return (m ?? 0) * 60 + (s ?? 0);
}

export async function expectPlaying(page: Page) {
  await expect(page.getByRole("button", { name: "Pause", exact: true }).first()).toBeVisible();
  const t0 = await elapsed(page);
  await expect.poll(() => elapsed(page), { timeout: 15_000 }).toBeGreaterThan(t0 + 1);
}

/** Switches Audius on or off for the signed-in account (null = the server's default). */
export async function setAudius(page: Page, value: boolean | null) {
  const origin = new URL(page.url()).origin;
  const res = await page.request.patch("/api/v1/me/settings", { data: { audius: value }, headers: { Origin: origin } });
  expect(res.ok()).toBe(true);
}
