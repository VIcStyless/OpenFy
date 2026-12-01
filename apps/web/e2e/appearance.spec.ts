import { expect, test } from "@playwright/test";
import { login } from "./helpers";

const cssVar = (page: import("@playwright/test").Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

test("light theme, accent, interface size and theme import/export", async ({ page }) => {
  test.skip(!!process.env.E2E_BASE_URL, "Changes the demo account's settings; local stack only");
  await login(page);
  await page.goto("/settings#appearance");
  try {
    await page.getByRole("radio", { name: /^Daylight/ }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.scheme)).toBe("light");
    expect((await cssVar(page, "--ofy-bg")).toLowerCase()).toBe("#eceef4");

    await page.getByRole("button", { name: "Accent #fb923c" }).click();
    await expect.poll(() => cssVar(page, "--ofy-accent")).toBe("#fb923c");
    await page.getByRole("radio", { name: "large", exact: true }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.style.fontSize)).toBe("106.25%");

    // Applied before the app loads on the next visit (no flash of the default theme).
    await page.goto("/library");
    expect(await page.evaluate(() => document.documentElement.dataset.scheme)).toBe("light");

    // Export the current theme, then import a custom one.
    await page.goto("/settings#appearance");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export current theme" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^openfy-theme-daylight.*\.json$/);
    const theme = { id: "e2e-mint", name: "E2E Mint", author: "tests", scheme: "dark", tokens: { bg: "#06110D", surface: "#0B1A15", card: "#10241D", elevated: "#163028", fg: "#E9FFF7", muted: "#86A89B", accent: "#34D399", "accent-2": "#A3E635", "accent-fg": "#04130D", glow: "52 211 153" } };
    await page.locator("input[type=file][accept*=json]").setInputFiles({ name: "mint.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(theme)) });
    await expect(page.getByText('Imported "E2E Mint"')).toBeVisible();
    await expect(page.getByRole("radio", { name: /E2E Mint/ })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: "Theme default" }).click();
    await expect.poll(() => cssVar(page, "--ofy-accent")).toBe("#34D399");
    // Invalid files are rejected with a clear message.
    await page.locator("input[type=file][accept*=json]").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"id":"x"}') });
    await expect(page.getByText(/Not a valid OpenFy theme/)).toBeVisible();
  } finally {
    await page.request.patch("/api/v1/me/settings", { headers: { Origin: new URL(page.url()).origin }, data: { theme: "midnight", accent: null, density: "default", customTheme: null } });
  }
});
