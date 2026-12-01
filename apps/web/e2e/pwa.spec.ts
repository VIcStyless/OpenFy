import { expect, test } from "@playwright/test";

// Installable app: manifest with icons (incl. maskable), service worker and offline page.
// (The service worker only registers in production builds; its offline behaviour is checked
// against `next start` — see docs/TRANSFORMATION.md.)
test("installable app: manifest, icons, service worker and offline page", async ({ page, request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  for (const icon of manifest.icons as { src: string }[]) expect((await request.get(icon.src)).ok()).toBe(true);
  const sw = await request.get("/sw.js");
  expect(sw.ok()).toBe(true);
  const code = await sw.text();
  expect(code).toContain("openfy-pages");
  expect(code).toMatch(/startsWith\("\/api\/"\)\) return/); // API responses are never cached

  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  await page.goto("/offline");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Local Files" })).toHaveAttribute("href", "/local");
});
