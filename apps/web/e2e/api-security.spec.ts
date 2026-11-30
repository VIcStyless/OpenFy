import { expect, test } from "@playwright/test";

const json = { "Content-Type": "application/json" };

test("API enforces CSRF origin checks, auth, RBAC and token scopes", async ({ request, baseURL }) => {
  // Cross-site login is rejected (login CSRF).
  const evil = await request.post("/api/v1/auth/login", { headers: { ...json, Origin: "https://evil.example" }, data: { identifier: "demo", password: "openfy-demo-2026" } });
  expect(evil.status()).toBe(403);

  // Anonymous access to private endpoints.
  expect((await request.get("/api/v1/library")).status()).toBe(401);
  expect((await request.get("/api/v1/admin/overview")).status()).toBe(401);

  // Sign in as a normal user → admin is forbidden.
  const ok = await request.post("/api/v1/auth/login", { headers: { ...json, Origin: baseURL! }, data: { identifier: "demo", password: "openfy-demo-2026" } });
  expect(ok.ok()).toBeTruthy();
  expect((await request.get("/api/v1/admin/overview")).status()).toBe(403);

  // Validation errors are 422 with a message.
  const bad = await request.post("/api/v1/playlists", { headers: { ...json, Origin: baseURL! }, data: { title: "", trackIds: "nope" } });
  expect(bad.status()).toBe(422);
  expect((await bad.json()).error.message).toBeTruthy();

  // Personal access token with read-only scope.
  const tok = await request.post("/api/v1/tokens", { headers: { ...json, Origin: baseURL! }, data: { name: "e2e", scopes: ["read"], expiresInDays: 1 } });
  const { token, item } = await tok.json();
  const auth = { Authorization: `Bearer ${token}` };
  expect((await request.get("/api/v1/library", { headers: auth })).status()).toBe(200);
  // read scope can't write, and tokens never reach session-only endpoints.
  const like = await request.put("/api/v1/tracks/doesnotmatter/like", { headers: auth });
  expect(like.status()).toBe(403);
  expect((await request.get("/api/v1/tokens", { headers: auth })).status()).toBe(403);
  await request.delete(`/api/v1/tokens/${item.id}`, { headers: { Origin: baseURL! } });
  expect((await request.get("/api/v1/library", { headers: auth })).status()).toBe(401);

  // Audio streaming supports HTTP ranges.
  const tracks = await (await request.get("/api/v1/tracks?limit=1")).json();
  const part = await request.get(tracks.items[0].streamUrl, { headers: { Range: "bytes=0-99" } });
  expect(part.status()).toBe(206);
  expect((await part.body()).length).toBe(100);
});

test("admin can load the dashboard data", async ({ request, baseURL }) => {
  const ok = await request.post("/api/v1/auth/login", { headers: { ...json, Origin: baseURL! }, data: { identifier: "admin", password: "openfy-admin-2026" } });
  expect(ok.ok()).toBeTruthy();
  const r = await request.get("/api/v1/admin/overview");
  expect(r.status()).toBe(200);
  const d = await r.json();
  expect(d.counts.tracks).toBeGreaterThan(30);
  expect((await request.get("/api/v1/admin/storage")).status()).toBe(200);
  expect((await request.get("/api/v1/admin/reports")).status()).toBe(200);
});
