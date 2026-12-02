import { expect, test } from "@playwright/test";
import { expectPlaying, login } from "./helpers";

// The music assistant needs an Anthropic API key on the server. Without one it must not show up;
// the chat itself is tested against a scripted stream (the browser side: streaming, steps,
// actions in the real player), so no model is called.

test("without an API key the assistant is hidden and its API refuses", async ({ page }) => {
  await login(page);
  const info = await (await page.request.get("/api/v1/assistant")).json();
  test.skip(info.enabled, "this server has the assistant configured");
  await expect(page.getByRole("button", { name: "Assistant" })).toHaveCount(0);
  await page.goto("/assistant");
  await expect(page.getByText("The assistant isn't available on this server")).toBeVisible();
  const res = await page.request.post("/api/v1/assistant", { data: { messages: [{ role: "user", text: "hola" }] }, headers: { Origin: new URL(page.url()).origin } });
  expect(res.status()).toBe(501);
});

test("the assistant streams its answer and plays what it found (scripted stream)", async ({ page }) => {
  await login(page);
  const home = await (await page.request.get("/api/v1/world/home?region=US&audius=0")).json();
  const song = home.youtubeChart?.[0];
  test.skip(!song, "no YouTube chart on this server");

  let sent: { messages: { role: string; text: string }[]; context: { region?: string; nowPlaying?: unknown } } | null = null;
  await page.route("**/api/v1/assistant", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { enabled: true, perUserPerDay: 20, userLeft: 19, totalLeft: 299 } });
    sent = route.request().postDataJSON();
    const events = [
      { type: "tool", name: "top_songs", label: "Checking the charts" },
      { type: "action", action: { type: "play", mode: "now", label: "Top songs", tracks: [song] } },
      { type: "text", delta: `Playing **${song.title}**` },
      { type: "text", delta: " for you." },
      { type: "memory", text: `[Songs found in this reply, for later: youtube:${song.id}]` },
      { type: "done", remaining: 18 },
    ];
    await route.fulfill({ status: 200, headers: { "content-type": "application/x-ndjson" }, body: events.map((e) => JSON.stringify(e)).join("\n") + "\n" });
  });

  await page.goto("/assistant");
  await page.getByLabel("Message the assistant").fill("Play the top song");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Checking the charts")).toBeVisible();
  await expect(page.getByText("for you.", { exact: false })).toBeVisible();
  await expect(page.locator("strong", { hasText: song.title })).toBeVisible();
  await expect(page.getByText(/18 messages left today/)).toBeVisible();
  await expect(page.getByRole("complementary", { name: "YouTube player" })).toBeVisible();
  await expectPlaying(page);
  expect(sent!.messages).toEqual([{ role: "user", text: "Play the top song" }]);
  expect(sent!.context.region).toMatch(/^[A-Z]{2}$/);

  // The next message carries the conversation, including the hidden notes about songs found.
  await page.getByLabel("Message the assistant").fill("Thanks");
  await page.getByRole("button", { name: "Send" }).click();
  await expect.poll(() => sent?.messages.length).toBe(3);
  expect(sent!.messages[1]!.text).toContain(`youtube:${song.id}`);
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(page.getByText("What do you feel like hearing?")).toBeVisible();
});
