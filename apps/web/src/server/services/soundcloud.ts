// SPDX-License-Identifier: AGPL-3.0-only
// SoundCloud's official public API (https://developers.soundcloud.com/docs/api/guide).
//
//  • The server authenticates as the registered app (OAuth client credentials, HTTP Basic) for
//    public data: track/creator/playlist search, creator pages and related tracks. The app token
//    is reused until it expires, then refreshed (SoundCloud allows 50 new tokens per 12 hours per
//    app), and kept sealed on disk so restarts don't burn new ones.
//  • Listeners can connect their own SoundCloud account (OAuth 2.1 authorization code + PKCE) to
//    see their likes and playlists. Only the sealed tokens are stored; everything else is live.
//  • Caching follows SoundCloud's API terms (session-based only): identical requests within one
//    minute share an in-memory answer, nothing is written to disk, nothing outlives a restart.
//  • Requests are throttled below SoundCloud's per-app limits, and its 429s are respected.
//  • Audio is never fetched, proxied or stored: songs play in SoundCloud's official widget.
import "server-only";
import { prisma } from "@openfy/database";
import {
  isSoundCloudUrn, mapSoundCloudPlaylist, mapSoundCloudTrack, mapSoundCloudUser, soundCloudCollection, soundCloudDate, soundCloudScene,
  type SoundCloudPlaylistDTO, type SoundCloudTrackDTO, type SoundCloudUserDTO,
} from "@openfy/shared";
import { deriveKey, oauthState, pkceChallenge, pkceVerifier, seal, unseal } from "@openfy/shared/oauth";
import { env } from "../env";
import { ApiError, badRequest } from "../http";
import { diskGet, diskSet } from "./disk-cache";

const API = env.soundcloud.apiBase;
const AUTH = env.soundcloud.authBase;
const UA = "OpenFy (+https://github.com/VIcStyless/OpenFy)";

export const soundcloudConfigured = () => !!(env.soundcloud.clientId && env.soundcloud.clientSecret);

export const notConfigured = () =>
  new ApiError(501, "SoundCloud search isn't set up on this server. SoundCloud links still play.", "not_configured");

function key(purpose: string) {
  return deriveKey(env.soundcloud.clientSecret, `soundcloud:${purpose}`);
}

// ── Throttling ─────────────────────────────────────────────────────
// SoundCloud allows on the order of 100 requests a minute per app; stay well below it.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 80;
const recent: number[] = [];
let blockedUntil = 0;

function takeSlot() {
  const now = Date.now();
  if (now < blockedUntil) throw new ApiError(503, "SoundCloud is limiting requests from this server. Try again in a few minutes.", "upstream_limited");
  while (recent.length && now - recent[0]! > WINDOW_MS) recent.shift();
  if (recent.length >= MAX_PER_WINDOW) throw new ApiError(503, "SoundCloud is busy on this server right now. Try again in a minute.", "busy");
  recent.push(now);
}

function noteLimit(res: Response) {
  const retry = Number(res.headers.get("retry-after"));
  const reset = Number(res.headers.get("x-ratelimit-reset"));
  const until = Number.isFinite(retry) && retry > 0 ? Date.now() + retry * 1000 : Number.isFinite(reset) && reset > 0 ? reset * 1000 : Date.now() + 5 * 60_000;
  blockedUntil = Math.min(until, Date.now() + 6 * 3_600_000);
}

// ── Session cache (one minute, memory only) ─────────────────────────
const CACHE_MS = 60_000;
const memo = new Map<string, { at: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

async function shared<T>(cacheKey: string, fn: () => Promise<T>): Promise<T> {
  const hit = memo.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as T;
  const running = inflight.get(cacheKey);
  if (running) return running as Promise<T>;
  const p = fn().then((value) => {
    memo.set(cacheKey, { at: Date.now(), value });
    if (memo.size > 300) for (const [k, v] of memo) if (Date.now() - v.at >= CACHE_MS || memo.size > 300) memo.delete(k);
    return value;
  }).finally(() => inflight.delete(cacheKey));
  inflight.set(cacheKey, p);
  return p;
}

// ── Tokens ─────────────────────────────────────────────────────────
interface TokenSet { accessToken: string; refreshToken: string | null; expiresAt: number; scope: string }

async function tokenRequest(form: Record<string, string>, basicAuth: boolean): Promise<TokenSet> {
  const headers: Record<string, string> = { Accept: "application/json; charset=utf-8", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA };
  // Client credentials: HTTP Basic only. Authorization code and refresh: credentials in the form.
  if (basicAuth) headers.Authorization = `Basic ${Buffer.from(`${env.soundcloud.clientId}:${env.soundcloud.clientSecret}`).toString("base64")}`;
  let res: Response;
  try {
    res = await fetch(`${AUTH}/oauth/token`, { method: "POST", headers, body: new URLSearchParams(form), signal: AbortSignal.timeout(10_000), redirect: "error" });
  } catch {
    throw new ApiError(502, "Couldn't reach SoundCloud. Try again in a moment.", "upstream");
  }
  if (res.status === 429) { noteLimit(res); throw new ApiError(503, "SoundCloud is limiting sign-ins from this server. Try again later.", "upstream_limited"); }
  if (!res.ok) throw new ApiError(502, res.status === 400 || res.status === 401 ? "SoundCloud didn't accept the request (the app's credentials or the sign-in may have expired)." : "SoundCloud couldn't sign in right now.", "upstream_auth");
  const j = (await res.json().catch(() => ({}))) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; scope?: unknown };
  if (typeof j.access_token !== "string" || !j.access_token) throw new ApiError(502, "SoundCloud sent an unexpected answer.", "upstream");
  const expiresIn = typeof j.expires_in === "number" && j.expires_in > 0 ? j.expires_in : 3600;
  return {
    accessToken: j.access_token,
    refreshToken: typeof j.refresh_token === "string" && j.refresh_token ? j.refresh_token : null,
    expiresAt: Date.now() + Math.max(60, expiresIn - 120) * 1000,
    scope: typeof j.scope === "string" ? j.scope.slice(0, 200) : "",
  };
}

const refreshGrant = (refreshToken: string) =>
  tokenRequest({ grant_type: "refresh_token", client_id: env.soundcloud.clientId, client_secret: env.soundcloud.clientSecret, refresh_token: refreshToken }, false);

let appToken: TokenSet | null = null;
let appTokenPending: Promise<TokenSet> | null = null;
const APP_TOKEN_KEY = "soundcloud:app-token";

async function loadAppToken(): Promise<TokenSet | null> {
  const stored = await diskGet<string>(APP_TOKEN_KEY);
  if (!stored) return null;
  const plain = unseal(stored.value, key("app-token"));
  try { return plain ? (JSON.parse(plain) as TokenSet) : null; } catch { return null; }
}

async function storeAppToken(t: TokenSet) {
  // Kept up to two weeks for its refresh token; the access token itself expires in about an hour.
  await diskSet(APP_TOKEN_KEY, seal(JSON.stringify(t), key("app-token")), 14 * 86_400_000);
}

async function getAppToken(force = false): Promise<string> {
  if (!soundcloudConfigured()) throw notConfigured();
  if (!force && appToken && appToken.expiresAt > Date.now()) return appToken.accessToken;
  appTokenPending ??= (async () => {
    const known = force ? appToken : appToken ?? (await loadAppToken());
    if (!force && known && known.expiresAt > Date.now()) return known;
    if (known?.refreshToken) {
      try { return await refreshGrant(known.refreshToken); } catch { /* single-use refresh token already spent: get a new token */ }
    }
    return tokenRequest({ grant_type: "client_credentials" }, true);
  })().then(async (t) => {
    appToken = t;
    await storeAppToken(t);
    return t;
  }).finally(() => { appTokenPending = null; });
  return (await appTokenPending).accessToken;
}

// ── API calls ──────────────────────────────────────────────────────
type Query = Record<string, string | number | boolean | undefined>;

async function call(url: string, token: string): Promise<Response> {
  takeSlot();
  try {
    return await fetch(url, { headers: { Accept: "application/json; charset=utf-8", Authorization: `OAuth ${token}`, "User-Agent": UA }, signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new ApiError(502, "Couldn't reach SoundCloud. Try again in a moment.", "upstream");
  }
}

function apiUrl(path: string, query: Query = {}): string {
  const u = new URL(path, API);
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") u.searchParams.set(k, String(v));
  return u.toString();
}

/** GET with the app token (one retry with a fresh token if SoundCloud rejects it). */
async function appGet<T>(url: string): Promise<T> {
  let res = await call(url, await getAppToken());
  if (res.status === 401) res = await call(url, await getAppToken(true));
  return read<T>(res);
}

async function read<T>(res: Response): Promise<T> {
  if (res.status === 429) { noteLimit(res); throw new ApiError(503, "SoundCloud is limiting requests from this server. Try again later.", "upstream_limited"); }
  if (res.status === 404) throw new ApiError(404, "SoundCloud doesn't have that (it may have been removed or made private).", "not_found");
  if (res.status === 401 || res.status === 403) throw new ApiError(502, "SoundCloud refused the request.", "upstream_auth");
  if (!res.ok) throw new ApiError(502, "SoundCloud couldn't answer right now.", "upstream");
  return (await res.json()) as T;
}

/** Only follows pagination links that SoundCloud itself issued, for the same resource. */
function nextLink(cursor: string | undefined, allowedPath: string): string | null {
  if (!cursor) return null;
  try {
    const url = new URL(Buffer.from(cursor, "base64url").toString("utf8"));
    if (url.origin !== API || url.pathname !== allowedPath) return null;
    return url.toString();
  } catch {
    return null;
  }
}
const toCursor = (next: string | null) => (next ? Buffer.from(next, "utf8").toString("base64url") : null);

const mapAll = <T>(items: unknown[], fn: (x: unknown) => T | null) => items.map(fn).filter((x): x is T => x !== null);

// ── Public catalog (app token) ─────────────────────────────────────
export interface TrackPage { tracks: SoundCloudTrackDTO[]; cursor: string | null }

export async function searchTracks(opts: { q?: string; genres?: string; tags?: string; createdFrom?: Date; limit?: number; cursor?: string }): Promise<TrackPage> {
  const limit = Math.min(50, Math.max(1, opts.limit ?? 30));
  const url = nextLink(opts.cursor, "/tracks") ?? apiUrl("/tracks", {
    q: opts.q?.slice(0, 120), genres: opts.genres?.slice(0, 200), tags: opts.tags?.slice(0, 200),
    "created_at[from]": opts.createdFrom ? soundCloudDate(opts.createdFrom) : undefined,
    access: "playable,preview", limit, linked_partitioning: true,
  });
  return shared(`tracks:${url}`, async () => {
    const { items, next } = soundCloudCollection(await appGet<unknown>(url), API);
    return { tracks: mapAll(items, mapSoundCloudTrack), cursor: toCursor(next) };
  });
}

export async function searchUsers(q: string, limit = 20): Promise<SoundCloudUserDTO[]> {
  const url = apiUrl("/users", { q: q.slice(0, 120), limit: Math.min(50, limit), linked_partitioning: true });
  return shared(`users:${url}`, async () => mapAll(soundCloudCollection(await appGet<unknown>(url)).items, mapSoundCloudUser));
}

export async function searchPlaylists(q: string, limit = 20): Promise<SoundCloudPlaylistDTO[]> {
  const url = apiUrl("/playlists", { q: q.slice(0, 120), show_tracks: false, access: "playable,preview", limit: Math.min(50, limit), linked_partitioning: true });
  return shared(`playlists:${url}`, async () => mapAll(soundCloudCollection(await appGet<unknown>(url)).items, mapSoundCloudPlaylist));
}

/** Popular new uploads in a scene: the last 30 days, ranked by plays within the page received. */
export async function sceneTracks(slug: string): Promise<{ name: string; tracks: SoundCloudTrackDTO[] }> {
  const scene = soundCloudScene(slug);
  if (!scene) throw badRequest("Unknown scene");
  const since = new Date(Date.now() - 30 * 86_400_000);
  since.setUTCHours(0, 0, 0, 0); // a stable URL for the whole day keeps requests shareable
  const page = await searchTracks({ q: scene.q, genres: scene.genres, createdFrom: since, limit: 50 });
  const tracks = page.tracks.filter((t) => t.access !== "blocked").sort((a, b) => (b.plays ?? 0) - (a.plays ?? 0)).slice(0, 30);
  return { name: scene.name, tracks };
}

export async function creator(urn: string, cursor?: string): Promise<{ user: SoundCloudUserDTO; tracks: SoundCloudTrackDTO[]; cursor: string | null }> {
  if (!isSoundCloudUrn(urn, "users")) throw badRequest("Invalid SoundCloud creator");
  const path = `/users/${urn}/tracks`;
  const tracksUrl = nextLink(cursor, path) ?? apiUrl(path, { access: "playable,preview", limit: 30, linked_partitioning: true });
  return shared(`creator:${urn}:${tracksUrl}`, async () => {
    const [u, t] = await Promise.all([appGet<unknown>(apiUrl(`/users/${urn}`)), appGet<unknown>(tracksUrl)]);
    const user = mapSoundCloudUser(u);
    if (!user) throw new ApiError(404, "SoundCloud doesn't have that creator.", "not_found");
    const { items, next } = soundCloudCollection(t, API);
    return { user, tracks: mapAll(items, mapSoundCloudTrack), cursor: toCursor(next) };
  });
}

export async function playlist(urn: string): Promise<{ playlist: SoundCloudPlaylistDTO; tracks: SoundCloudTrackDTO[] }> {
  if (!isSoundCloudUrn(urn, "playlists")) throw badRequest("Invalid SoundCloud playlist");
  return shared(`playlist:${urn}`, async () => {
    const [p, t] = await Promise.all([
      appGet<unknown>(apiUrl(`/playlists/${urn}`, { show_tracks: false })),
      appGet<unknown>(apiUrl(`/playlists/${urn}/tracks`, { access: "playable,preview", limit: 100, linked_partitioning: true })),
    ]);
    const pl = mapSoundCloudPlaylist(p);
    if (!pl) throw new ApiError(404, "SoundCloud doesn't have that playlist.", "not_found");
    return { playlist: pl, tracks: mapAll(soundCloudCollection(t).items, mapSoundCloudTrack) };
  });
}

export async function related(urn: string, limit = 20): Promise<SoundCloudTrackDTO[]> {
  if (!isSoundCloudUrn(urn, "tracks")) throw badRequest("Invalid SoundCloud track");
  const url = apiUrl(`/tracks/${urn}/related`, { access: "playable,preview", limit: Math.min(50, limit), linked_partitioning: true });
  return shared(`related:${url}`, async () => mapAll(soundCloudCollection(await appGet<unknown>(url)).items, mapSoundCloudTrack));
}

// ── Listener accounts (authorization code + PKCE) ──────────────────
export const OAUTH_COOKIE = "ofy_sc_oauth";
const OAUTH_TTL_MS = 10 * 60_000;

/** Where to send the listener to approve OpenFy, plus the sealed state to keep in a cookie. */
export function beginConnect(userId: string): { url: string; cookie: string } {
  if (!soundcloudConfigured()) throw notConfigured();
  const verifier = pkceVerifier();
  const state = oauthState();
  const url = new URL(`${AUTH}/authorize`);
  url.search = new URLSearchParams({
    client_id: env.soundcloud.clientId,
    redirect_uri: env.soundcloud.redirectUri,
    response_type: "code",
    code_challenge: pkceChallenge(verifier),
    code_challenge_method: "S256",
    state,
  }).toString();
  return { url: url.toString(), cookie: seal(JSON.stringify({ s: state, v: verifier, u: userId, t: Date.now() }), key("oauth-state")) };
}

/** Checks the callback against the cookie, exchanges the code and stores the sealed tokens. */
export async function finishConnect(userId: string, params: { code: string | null; state: string | null; error: string | null }, cookie: string | undefined): Promise<void> {
  if (!soundcloudConfigured()) throw notConfigured();
  if (params.error) throw badRequest(params.error === "access_denied" ? "You didn't allow OpenFy to connect to SoundCloud." : "SoundCloud couldn't connect your account.");
  const raw = cookie ? unseal(cookie, key("oauth-state")) : null;
  let saved: { s?: string; v?: string; u?: string; t?: number } = {};
  try { saved = raw ? JSON.parse(raw) : {}; } catch { /* treated as missing */ }
  if (!saved.s || !saved.v || saved.u !== userId || !saved.t || Date.now() - saved.t > OAUTH_TTL_MS || saved.s !== params.state) {
    throw badRequest("This SoundCloud sign-in expired or didn't start here. Try connecting again.");
  }
  if (!params.code || params.code.length > 500) throw badRequest("SoundCloud didn't send an authorization code.");
  const t = await tokenRequest({
    grant_type: "authorization_code",
    client_id: env.soundcloud.clientId,
    client_secret: env.soundcloud.clientSecret,
    redirect_uri: env.soundcloud.redirectUri,
    code_verifier: saved.v,
    code: params.code,
  }, false);
  await saveConnection(userId, t);
}

async function saveConnection(userId: string, t: TokenSet) {
  const k = key("user-tokens");
  const data = { accessToken: seal(t.accessToken, k), refreshToken: t.refreshToken ? seal(t.refreshToken, k) : null, expiresAt: new Date(t.expiresAt), scope: t.scope };
  await prisma.providerConnection.upsert({ where: { userId_provider: { userId, provider: "soundcloud" } }, create: { userId, provider: "soundcloud", ...data }, update: data });
}

const refreshing = new Map<string, Promise<string | null>>();

/** The listener's access token (refreshed when needed), or null when they aren't connected. */
async function userToken(userId: string): Promise<string | null> {
  if (!soundcloudConfigured()) return null;
  const row = await prisma.providerConnection.findUnique({ where: { userId_provider: { userId, provider: "soundcloud" } } });
  if (!row) return null;
  const k = key("user-tokens");
  const access = unseal(row.accessToken, k);
  if (access && row.expiresAt && row.expiresAt.getTime() > Date.now()) return access;
  const refresh = row.refreshToken ? unseal(row.refreshToken, k) : null;
  if (!refresh) { await prisma.providerConnection.delete({ where: { id: row.id } }).catch(() => undefined); return null; }
  let pending = refreshing.get(userId);
  if (!pending) {
    pending = refreshGrant(refresh)
      .then(async (t) => { await saveConnection(userId, t); return t.accessToken; })
      .catch(async (e) => {
        // A rejected refresh token means the listener revoked access: forget the connection.
        if (e instanceof ApiError && e.code === "upstream_auth") await prisma.providerConnection.delete({ where: { id: row.id } }).catch(() => undefined);
        return null;
      })
      .finally(() => refreshing.delete(userId));
    refreshing.set(userId, pending);
  }
  return pending;
}

export async function isConnected(userId: string) {
  return !!(await prisma.providerConnection.findUnique({ where: { userId_provider: { userId, provider: "soundcloud" } }, select: { id: true } }));
}

/** The connected listener's profile, likes and playlists, fetched live (never stored). */
export async function myLibrary(userId: string): Promise<{ profile: SoundCloudUserDTO | null; likes: SoundCloudTrackDTO[]; playlists: SoundCloudPlaylistDTO[] } | null> {
  const token = await userToken(userId);
  if (!token) return null;
  const get = async (url: string) => {
    const res = await call(url, token);
    if (res.status === 401) throw new ApiError(401, "SoundCloud signed you out. Connect your account again.", "upstream_auth");
    return read<unknown>(res);
  };
  const [me, likes, lists] = await Promise.all([
    get(apiUrl("/me")),
    get(apiUrl("/me/likes/tracks", { access: "playable,preview", limit: 50, linked_partitioning: true })),
    get(apiUrl("/me/playlists", { show_tracks: false, limit: 50, linked_partitioning: true })),
  ]);
  return { profile: mapSoundCloudUser(me), likes: mapAll(soundCloudCollection(likes).items, mapSoundCloudTrack), playlists: mapAll(soundCloudCollection(lists).items, mapSoundCloudPlaylist) };
}

/** Revokes OpenFy's tokens at SoundCloud (best effort) and deletes them here right away. */
export async function disconnect(userId: string): Promise<void> {
  const row = await prisma.providerConnection.findUnique({ where: { userId_provider: { userId, provider: "soundcloud" } } });
  if (!row) return;
  const access = soundcloudConfigured() ? unseal(row.accessToken, key("user-tokens")) : null;
  if (access) {
    await fetch(`${API}/disconnect`, { method: "POST", headers: { Authorization: `OAuth ${access}`, "User-Agent": UA }, signal: AbortSignal.timeout(6000) }).catch(() => undefined);
  }
  await prisma.providerConnection.delete({ where: { id: row.id } }).catch(() => undefined);
}
