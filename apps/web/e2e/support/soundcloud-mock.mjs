// SPDX-License-Identifier: AGPL-3.0-only
// A local stand-in for SoundCloud's public API and OAuth server, shaped after the official docs
// (https://developers.soundcloud.com/docs/api/guide), for testing OpenFy's SoundCloud integration
// without real credentials. It enforces what SoundCloud documents: client credentials with HTTP
// Basic only, "Authorization: OAuth <token>" on API calls, authorization code + PKCE (S256), single
// use codes, and logs what OpenFy sent (GET /__log) so tests can assert on it.
//
//   node e2e/support/soundcloud-mock.mjs            (listens on 127.0.0.1:4810)
//   SOUNDCLOUD_CLIENT_ID=test-client SOUNDCLOUD_CLIENT_SECRET=test-secret \
//   SOUNDCLOUD_API_URL=http://127.0.0.1:4810 SOUNDCLOUD_AUTH_URL=http://127.0.0.1:4810 pnpm dev
//
// Track metadata points at a real public track (soundcloud:tracks:293, "Flickermood" by forss),
// so SoundCloud's official widget can play it during the test.
import { createHash } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.MOCK_PORT ?? 4810);
const BASE = `http://127.0.0.1:${PORT}`;
const CLIENT_ID = "test-client";
const CLIENT_SECRET = "test-secret";

const log = [];
const codes = new Map(); // code → { challenge, redirect }
const tokens = new Map([]); // token → "app" | "user"
let seq = 0;

const user = { urn: "soundcloud:users:1001", username: "forss", avatar_url: "https://i1.sndcdn.com/avatars-000000000001-abcdef-large.jpg", permalink_url: "https://soundcloud.com/forss", followers_count: 4200, track_count: 12, city: "Stockholm", country: "Sweden" };
const track = (n, title, extra = {}) => ({
  kind: "track", urn: n === 293 ? "soundcloud:tracks:293" : `soundcloud:tracks:${n}`, title, user, metadata_artist: "",
  artwork_url: "https://i1.sndcdn.com/artworks-000000000293-xyzxyz-large.jpg", duration: 213000, genre: "Electronic", tag_list: 'demo "sound check"',
  playback_count: 100000 - n, favoritings_count: 900, reposts_count: 30, bpm: 120, created_at: "2025/11/20 10:00:00 +0000",
  permalink_url: n === 293 ? "https://soundcloud.com/forss/flickermood" : `https://soundcloud.com/forss/demo-${n}`, access: "playable", streamable: true, ...extra,
});
const page1 = [track(293, "Flickermood"), track(1001, "Second Wind"), track(1002, "Members Only", { access: "preview" }), track(1003, "Not Here", { access: "blocked" })];
const page2 = [track(1004, "Page Two Song")];

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}
async function body(req) {
  let s = "";
  for await (const c of req) s += c;
  return new URLSearchParams(s);
}
const issue = (kind) => { const t = `${kind}-token-${++seq}`; tokens.set(t, kind); return t; };

createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  const auth = req.headers.authorization ?? "";
  if (url.pathname === "/__log") return json(res, 200, log);
  if (url.pathname === "/__reset") { log.length = 0; return json(res, 200, { ok: true }); }

  if (url.pathname === "/oauth/token" && req.method === "POST") {
    const form = await body(req);
    const entry = { at: "token", grant: form.get("grant_type"), basic: auth.startsWith("Basic "), bodySecret: form.has("client_secret") };
    log.push(entry);
    if (form.get("grant_type") === "client_credentials") {
      // "Sending credentials in the request body is not supported."
      const ok = auth === `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}` && !form.has("client_secret");
      if (!ok) return json(res, 401, { error: "invalid_client" });
      return json(res, 200, { access_token: issue("app"), refresh_token: `app-refresh-${seq}`, expires_in: 3600, scope: "" });
    }
    if (form.get("grant_type") === "authorization_code") {
      const saved = codes.get(form.get("code"));
      codes.delete(form.get("code")); // single use
      const verifier = form.get("code_verifier") ?? "";
      const challenge = createHash("sha256").update(verifier).digest("base64url");
      entry.pkce = !!saved && saved.challenge === challenge;
      entry.redirectMatches = !!saved && saved.redirect === form.get("redirect_uri");
      if (!saved || !entry.pkce || !entry.redirectMatches || form.get("client_id") !== CLIENT_ID || form.get("client_secret") !== CLIENT_SECRET) return json(res, 400, { error: "invalid_grant" });
      return json(res, 200, { access_token: issue("user"), refresh_token: `user-refresh-${seq}`, expires_in: 3600, scope: "" });
    }
    if (form.get("grant_type") === "refresh_token") return json(res, 200, { access_token: issue(String(form.get("refresh_token")).startsWith("user") ? "user" : "app"), refresh_token: `refresh-${seq}`, expires_in: 3600 });
    return json(res, 400, { error: "unsupported_grant_type" });
  }

  if (url.pathname === "/authorize") {
    const p = url.searchParams;
    log.push({ at: "authorize", params: Object.fromEntries(p) });
    if (p.get("client_id") !== CLIENT_ID || p.get("response_type") !== "code" || p.get("code_challenge_method") !== "S256" || !p.get("code_challenge") || !p.get("state") || !p.get("redirect_uri")) {
      res.writeHead(400).end("bad authorize request");
      return;
    }
    const code = `code-${++seq}`;
    codes.set(code, { challenge: p.get("code_challenge"), redirect: p.get("redirect_uri") });
    res.writeHead(302, { location: `${p.get("redirect_uri")}?code=${code}&state=${encodeURIComponent(p.get("state"))}` }).end();
    return;
  }

  // API calls: "Authorization: OAuth ACCESS_TOKEN".
  const token = auth.startsWith("OAuth ") ? auth.slice(6) : "";
  const kind = tokens.get(token);
  log.push({ at: "api", method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), kind: kind ?? null });
  if (!kind) return json(res, 401, { code: 401, message: "Unauthorized" });
  const p = url.pathname;
  if (p === "/tracks") {
    if (url.searchParams.get("cursor") === "page2") return json(res, 200, { collection: page2 });
    const next = new URL(`${BASE}/tracks`);
    url.searchParams.forEach((v, k) => next.searchParams.set(k, v));
    next.searchParams.set("cursor", "page2");
    return json(res, 200, { collection: page1, next_href: next.toString() });
  }
  if (p === "/users") return json(res, 200, { collection: [user] });
  if (p === "/playlists") return json(res, 200, { collection: [{ urn: "soundcloud:playlists:77", title: "Forss Essentials", user, track_count: 2, duration: 400000, likes_count: 12, permalink_url: "https://soundcloud.com/forss/sets/essentials", artwork_url: null }] });
  if (p === "/users/soundcloud:users:1001") return json(res, 200, user);
  if (p === "/users/soundcloud:users:1001/tracks") return json(res, 200, { collection: page1 });
  if (p === "/tracks/soundcloud:tracks:293/related") return json(res, 200, { collection: [page1[1], page2[0]] });
  if (p === "/playlists/soundcloud:playlists:77") return json(res, 200, { urn: "soundcloud:playlists:77", title: "Forss Essentials", user, track_count: 2, duration: 400000, permalink_url: "https://soundcloud.com/forss/sets/essentials" });
  if (p === "/playlists/soundcloud:playlists:77/tracks") return json(res, 200, { collection: page1.slice(0, 2) });
  if (p.startsWith("/me")) {
    if (kind !== "user") return json(res, 403, { message: "Needs a user token" });
    if (p === "/me") return json(res, 200, { ...user, urn: "soundcloud:users:2002", username: "openfy-tester", permalink_url: "https://soundcloud.com/openfy-tester" });
    if (p === "/me/likes/tracks") return json(res, 200, { collection: [page1[0]] });
    if (p === "/me/playlists") return json(res, 200, { collection: [] });
  }
  if (p === "/disconnect" && req.method === "POST") { tokens.delete(token); res.writeHead(204).end(); return; }
  json(res, 404, { code: 404, message: "Not found" });
}).listen(PORT, "127.0.0.1", () => console.log(`SoundCloud stand-in on ${BASE}`));
