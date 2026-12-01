import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("two listeners share a synchronized room queue in real time", async ({ browser }) => {
  const host = await (await browser.newContext()).newPage();
  const guest = await (await browser.newContext()).newPage();
  await login(host, "demo");
  await login(guest, "lucia");

  await host.goto("/community#rooms");
  await host.getByRole("button", { name: "Start a room" }).click();
  await host.getByLabel("Room name").fill("E2E Room");
  await host.getByRole("button", { name: "Create room" }).click();
  await host.waitForURL(/\/rooms\/[A-Z0-9]{6}$/);
  const url = host.url();
  await expect(host.getByRole("heading", { name: "E2E Room" })).toBeVisible();

  await guest.goto(url);
  await expect(guest.getByText(/2 listening/)).toBeVisible();
  await expect(host.getByText(/2 listening/)).toBeVisible();

  // Guest queues a track → it starts playing for everyone.
  await guest.getByLabel("Search songs to add to room").fill("Moss");
  await guest.getByRole("button", { name: /Moss Garden/ }).first().click();
  await expect(host.getByRole("heading", { name: "Moss Garden" })).toBeVisible();
  await expect(guest.getByRole("heading", { name: "Moss Garden" })).toBeVisible();

  // Queue + votes propagate.
  await host.getByLabel("Search songs to add to room").fill("Relay");
  await host.getByRole("button", { name: /Relay 9/ }).first().click();
  await expect(guest.getByText("Relay 9")).toBeVisible();

  // Only the host controls playback by default.
  await expect(guest.getByRole("button", { name: "Skip" })).toHaveCount(0);
  await host.getByRole("button", { name: "Skip" }).click();
  await expect(guest.getByRole("heading", { name: "Relay 9" })).toBeVisible();

  // Chat, and the host can delete any message.
  await guest.getByLabel("Chat message").fill("hello from e2e");
  await guest.keyboard.press("Enter");
  await expect(host.getByText("hello from e2e")).toBeVisible();
  await host.getByText("hello from e2e").hover();
  await host.getByRole("button", { name: "Delete message" }).click();
  await expect(guest.getByText("hello from e2e")).toHaveCount(0);

  // Reactions float up for everyone.
  await guest.getByRole("button", { name: "React 🔥" }).click();
  await expect(host.locator("span[title]").filter({ hasText: "🔥" }).first()).toBeVisible();

  // Host hands the room over, gets it back, then removes the guest (who can't rejoin).
  const guestName = await guest.evaluate(() => fetch("/api/v1/me").then((r) => r.json()).then((d) => d.user.displayName as string));
  await host.getByRole("button", { name: `Options for ${guestName}` }).click();
  await host.getByRole("menuitem", { name: "Make host" }).click();
  await expect(guest.getByRole("button", { name: "Skip" })).toBeVisible();
  await expect(host.getByRole("button", { name: "Skip" })).toHaveCount(0);
  const hostName = await host.evaluate(() => fetch("/api/v1/me").then((r) => r.json()).then((d) => d.user.displayName as string));
  await guest.getByRole("button", { name: `Options for ${hostName}` }).click();
  await guest.getByRole("menuitem", { name: "Make host" }).click();
  await expect(host.getByRole("button", { name: "Skip" })).toBeVisible();
  host.once("dialog", (d) => void d.accept());
  await host.getByRole("button", { name: `Options for ${guestName}` }).click();
  await host.getByRole("menuitem", { name: "Remove from room" }).click();
  await expect(guest.getByText("The host removed you from this room").first()).toBeVisible();
  await expect(host.getByText(/1 listening/)).toBeVisible();

  host.once("dialog", (d) => d.accept());
  await host.getByRole("button", { name: "Close room" }).click();
  await host.waitForURL(/community/);
});
