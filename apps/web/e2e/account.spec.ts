import { expect, test } from "@playwright/test";

test("register, like a song, build a playlist and find it in the library", async ({ page }) => {
  const id = Date.now().toString(36);
  await page.goto("/register");
  await page.fill("input[name=email]", `e2e_${id}@example.com`);
  await page.fill("input[name=username]", `e2e_${id}`);
  await page.fill("input[name=displayName]", "E2E Tester");
  await page.fill("input[name=password]", "correct-horse-battery");
  await page.click("button[type=submit]");
  await page.waitForURL("/");
  await expect(page.getByRole("heading", { name: /E2E/ })).toBeVisible();

  // Like a track from an album page.
  await page.goto("/album/neon-tidal-coastline-arcade");
  await page.getByRole("button", { name: "Save to Liked Songs" }).first().click();
  await expect(page.getByText("Added to Liked Songs")).toBeVisible();

  // Create a playlist and add a song through search.
  await page.goto("/playlists");
  await page.getByRole("button", { name: "New playlist" }).click();
  await page.getByLabel("Title").fill("E2E Mix");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("heading", { name: "E2E Mix" })).toBeVisible();
  await page.getByLabel("Search songs to add").fill("Rooftop Theory");
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await expect(page.getByText(/Added “Rooftop Theory”/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Rooftop Theory" })).toBeVisible();

  await page.goto("/library?tab=liked");
  await expect(page.getByRole("button", { name: "Arcade Horizon" })).toBeVisible();
  await page.goto("/library?tab=playlists");
  await expect(page.locator("main").getByText("E2E Mix")).toBeVisible();

  // Regular users can't reach the admin console.
  await page.goto("/admin");
  await expect(page.getByText("Staff only")).toBeVisible();
});
