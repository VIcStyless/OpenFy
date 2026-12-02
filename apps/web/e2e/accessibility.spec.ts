import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

// Automated accessibility checks (axe-core, WCAG 2.1 A/AA) on the main pages: no critical or
// serious violations. Third-party embedded players (YouTube, SoundCloud) are outside OpenFy's
// control and excluded.
async function expectAccessible(page: Page, path: string) {
  await page.goto(path, { waitUntil: "load" });
  await page.waitForTimeout(2500);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).exclude("iframe").analyze();
  const serious = results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  const report = serious.map((v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.slice(0, 3).map((n) => `    ${n.target.join(" ")}`).join("\n")}`).join("\n");
  expect(serious, `${path}\n${report}`).toEqual([]);
}

test("signed-out pages have no serious accessibility violations", async ({ page }) => {
  for (const path of ["/", "/login", "/register"]) await expectAccessible(page, path);
});

test("main signed-in pages have no serious accessibility violations", async ({ page }) => {
  test.setTimeout(240_000);
  await login(page);
  for (const path of ["/", "/search", "/search?q=lluvia", "/discover", "/soundcloud", "/playlists", "/local", "/library", "/stats", "/settings", "/community", "/sources"]) {
    await expectAccessible(page, path);
  }
});
