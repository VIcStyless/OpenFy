import { expect, test } from "@playwright/test";
import { collectPageErrors, login } from "./helpers";

// Responses the app can't read — cut off by the network, or an HTML page from a proxy in front of
// the server — must surface as errors the page handles, never as data of the wrong shape.

test("an unreadable API response hides that section instead of crashing the page", async ({ page }) => {
  const errors = collectPageErrors(page);
  await login(page);
  await page.route("**/api/v1/recommendations/for-you*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Bad gateway</title><h1>Bad gateway</h1>" }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening)/ })).toBeVisible();
  await expect(page.getByLabel("Loading your picks")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "This page hit a wrong note" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Your Daily Mix" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Explore by genre" })).toBeVisible(); // the rest of Home still works
  expect(errors).toEqual([]);
});
