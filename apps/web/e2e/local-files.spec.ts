import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { expectPlaying } from "./helpers";

test("imports a local MP3, reads its ID3 tags, detects duplicates and plays it", async ({ page }) => {
  const dir = join(__dirname, "../../../storage/audio/demo");
  const file = join(dir, readdirSync(dir).find((f) => f.startsWith("mirela-sol--cafe"))!);
  await page.goto("/local");
  await page.locator("input[type=file][multiple][accept]").setInputFiles(file);
  await expect(page.getByText("Café con Lluvia").first()).toBeVisible();
  await expect(page.getByText("Mirela Sol").first()).toBeVisible();

  // Importing the same file again is detected as an exact duplicate.
  await page.locator("input[type=file][multiple][accept]").setInputFiles(file);
  await expect(page.getByText(/Skipped 1 exact duplicate/)).toBeVisible();

  await page.getByRole("button", { name: "Play Café con Lluvia" }).click();
  await expectPlaying(page);
  await expect(page.getByText("Local", { exact: true }).first()).toBeVisible();
});
