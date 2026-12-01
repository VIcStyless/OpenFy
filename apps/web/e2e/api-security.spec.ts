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

test("per-account lockout counts wrong passwords only", async ({ request, baseURL }) => {
  test.skip(!!process.env.E2E_BASE_URL, "Registers an account; local stack only");
  const H = { Origin: baseURL! };
  const id = `e2e_${Date.now().toString(36)}`;
  expect((await request.post("/api/v1/auth/register", { headers: H, data: { email: `${id}@example.com`, username: id, displayName: "Lock Test", password: "correct-horse-battery" } })).ok()).toBeTruthy();
  // Many successful sign-ins never lock the account.
  for (let i = 0; i < 10; i++) expect((await request.post("/api/v1/auth/login", { headers: H, data: { identifier: id, password: "correct-horse-battery" } })).status()).toBe(200);
  // Eight wrong passwords do, even for the right one afterwards.
  for (let i = 0; i < 8; i++) expect((await request.post("/api/v1/auth/login", { headers: H, data: { identifier: id, password: "wrong-password-123" } })).status()).toBe(401);
  expect((await request.post("/api/v1/auth/login", { headers: H, data: { identifier: id, password: "correct-horse-battery" } })).status()).toBe(429);
});

test("oversized JSON bodies are rejected before parsing", async ({ request, baseURL }) => {
  const res = await request.post("/api/v1/auth/login", { headers: { Origin: baseURL!, "Content-Type": "application/json" }, data: JSON.stringify({ identifier: "x", password: "y".repeat(1_200_000) }) });
  expect(res.status()).toBe(413);
  expect((await res.json()).error.code).toBe("too_large");
});
