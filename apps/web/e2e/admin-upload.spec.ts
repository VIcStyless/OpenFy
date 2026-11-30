import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

test("admin upload pipeline: content sniffing, draft, review, publish", async ({ request, baseURL, playwright }) => {
  const H = { Origin: baseURL! };
  expect((await request.post("/api/v1/auth/login", { headers: H, data: { identifier: "admin", password: "openfy-admin-2026" } })).ok()).toBeTruthy();
  const artists = await (await request.get("/api/v1/admin/artists")).json();
  const artistId = artists.items[0].id;
  const meta = { title: "E2E Upload", artistId, license: "CC_BY", licenseHolder: "E2E Rights Ltd", rightsConfirmed: true, moodSlugs: ["chill"], genreSlug: "lofi" };

  // A text file renamed to .mp3 is rejected by magic-byte sniffing.
  const fake = await request.post("/api/v1/admin/tracks", { headers: H, multipart: { file: { name: "evil.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("<script>alert(1)</script>".repeat(10)) }, meta: JSON.stringify(meta) } });
  expect(fake.status()).toBe(415);

  // Missing rights confirmation is rejected.
  const dir = join(__dirname, "../../../storage/audio/demo");
  const buf = readFileSync(join(dir, readdirSync(dir).find((f) => f.endsWith(".mp3"))!));
  const noRights = await request.post("/api/v1/admin/tracks", { headers: H, multipart: { file: { name: "a.mp3", mimeType: "audio/mpeg", buffer: buf }, meta: JSON.stringify({ ...meta, rightsConfirmed: false }) } });
  expect(noRights.status()).toBe(422);

  const up = await request.post("/api/v1/admin/tracks", { headers: H, multipart: { file: { name: "a.mp3", mimeType: "audio/mpeg", buffer: buf }, meta: JSON.stringify(meta) } });
  expect(up.status()).toBe(200);
  const { track } = await up.json();
  expect(track.status).toBe("DRAFT");
  expect(track.durationMs).toBeGreaterThan(30_000);

  // Drafts are invisible to the public…
  const anon = await playwright.request.newContext({ baseURL });
  expect((await anon.get(`/api/v1/tracks/${track.id}/stream`)).status()).toBe(404);
  expect((await anon.get(`/api/v1/tracks/${track.id}`)).status()).toBe(404);
  expect((await request.get(`/api/v1/tracks/${track.id}/stream`, { headers: { Range: "bytes=0-9" } })).status()).toBe(206); // staff can preview
  // …and appear in the review queue.
  const queue = await (await request.get("/api/v1/admin/uploads?status=PENDING")).json();
  const item = queue.items.find((u: { track: { id: string } | null }) => u.track?.id === track.id);
  expect(item).toBeTruthy();
  expect((await request.patch(`/api/v1/admin/uploads/${item.id}`, { headers: H, data: { decision: "publish" } })).ok()).toBeTruthy();
  const pub = await (await request.get(`/api/v1/tracks/${track.id}`)).json();
  expect(pub.track.license).toBe("CC_BY");
  expect(pub.track.status).toBe("PUBLISHED");

  // Clean up.
  expect((await request.delete(`/api/v1/admin/tracks/${track.id}`, { headers: H })).ok()).toBeTruthy();
});
