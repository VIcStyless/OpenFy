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

  // Chat.
  await guest.getByLabel("Chat message").fill("hello from e2e");
  await guest.keyboard.press("Enter");
  await expect(host.getByText("hello from e2e")).toBeVisible();

  host.once("dialog", (d) => d.accept());
  await host.getByRole("button", { name: "Close room" }).click();
  await host.waitForURL(/community/);
});
