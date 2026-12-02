// SPDX-License-Identifier: AGPL-3.0-only
// The world catalog (see packages/shared/src/world.ts). Talks to two public, documented APIs:
//   • Audius (https://docs.audius.org) — no key needed; its API offers streaming to third-party
//     apps. Gated (paid/premium) tracks are filtered out; we never try to unlock them.
//   • YouTube Data API v3 — only with YOUTUBE_API_KEY; videos play in YouTube's official player.
// Only metadata passes through this server, and responses are cached to be gentle on both APIs.
import "server-only";
import { prisma, type WorldTrack } from "@openfy/database";
import { cleanMusicTitle, sceneBySlug, youtubeGenreFor, youtubeGenreFromSlug, youtubeTopicGenre, type WorldArtistDTO, type WorldPlaylistDTO, type WorldTrackDTO, type YoutubeGenre } from "@openfy/shared";
import { env } from "../env";
import { ApiError, notFound } from "../http";
import { diskGet, diskSet } from "./disk-cache";
import { resolveExternal } from "./external";

const AUDIUS = "https://api.audius.co/v1";
const APP = "OpenFy";

// ── tiny TTL cache ───────────────────────────────────────────────
const cache = new Map<string, { at: number; ttl: number; value: unknown }>();
const remember = (key: string, value: unknown, ttlMs: number) => {
  if (cache.size > 800) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), ttl: ttlMs, value });
};

/** A fresh cached answer (memory, then disk), or null. */
async function peek<T>(key: string): Promise<T | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value as T;
  const disk = await diskGet<T>(key);
  if (!disk) return null;
  remember(key, disk.value, disk.expiresAt - Date.now());
  return disk.value;
}

/**
 * `fn` may call `degraded()` when part of the answer failed: that result is kept for 1 minute only.
 * With `persist`, complete answers are also kept on disk (for calls YouTube limits per day).
 */
async function cached<T>(key: string, ttlSec: number, fn: (degraded: () => void) => Promise<T>, opts: { persist?: boolean } = {}): Promise<T> {
  const known = opts.persist ? await peek<T>(key) : null;
  if (known !== null) return known;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value as T;
  let partial = false;
  const value = await fn(() => { partial = true; });
  const ttlMs = (partial ? Math.min(60, ttlSec) : ttlSec) * 1000;
  remember(key, value, ttlMs);
  if (opts.persist && !partial) await diskSet(key, value, ttlMs);
  return value;
}

async function audius<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const qs = new URLSearchParams({ app_name: APP });
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
  let res: Response;
  try {
    res = await fetch(`${AUDIUS}${path}?${qs}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000), redirect: "error" });
  } catch {
    throw new ApiError(502, "Couldn't reach Audius. Try again in a moment.", "upstream");
  }
  if (res.status === 404 || res.status === 400) throw notFound();
  if (!res.ok) throw new ApiError(502, "Audius is having trouble right now. Try again in a moment.", "upstream");
  return ((await res.json()) as { data: T }).data;
}

// ── Audius → DTOs ────────────────────────────────────────────────
type Sizes = Record<string, string> | null | undefined;
interface AUser {
  id: string; handle: string; name: string; bio?: string | null; follower_count?: number; track_count?: number;
  is_verified?: boolean; is_deactivated?: boolean; profile_picture?: Sizes; cover_photo?: Sizes;
}
interface ATrack {
  id: string; title: string; duration?: number; genre?: string | null; mood?: string | null; bpm?: number | null; musical_key?: string | null;
  play_count?: number; permalink?: string; artwork?: Sizes; user: AUser;
  is_streamable?: boolean; is_stream_gated?: boolean; is_delete?: boolean; is_unlisted?: boolean; is_available?: boolean;
}
interface APlaylist {
  id: string; playlist_name: string; description?: string | null; artwork?: Sizes; user: AUser; track_count?: number;
  is_album?: boolean; total_play_count?: number; permalink?: string; is_private?: boolean; is_delete?: boolean;
}

const https = (u: string | undefined | null) => (u && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : null);
const pick = (s: Sizes, ...keys: string[]) => {
  for (const k of keys) { const u = https(s?.[k]); if (u) return u; }
  return null;
};
const page = (permalink: string | undefined, fallback: string) => (permalink && permalink.startsWith("/") ? `https://audius.co${encodeURI(decodeURI(permalink))}` : fallback);
const art = (id: string) => `/api/v1/art/album/${encodeURIComponent(`audius-${id}`)}`;

const playable = (t: ATrack) => t && t.is_streamable !== false && !t.is_stream_gated && !t.is_delete && !t.is_unlisted && t.is_available !== false && !t.user?.is_deactivated;

const toTrack = (t: ATrack): WorldTrackDTO => ({
  provider: "audius", id: t.id, title: t.title.slice(0, 300), artist: (t.user?.name || t.user?.handle || "Unknown").slice(0, 200), artistId: t.user?.id ?? null,
  artworkUrl: pick(t.artwork, "480x480", "1000x1000", "150x150") ?? art(t.id), durationMs: Math.round((t.duration ?? 0) * 1000),
  genre: t.genre || null, mood: t.mood || null, bpm: t.bpm ? Math.round(t.bpm) : null, musicalKey: t.musical_key || null,
  plays: t.play_count ?? null, url: page(t.permalink, "https://audius.co"),
});
const tracks = (list: ATrack[] | null | undefined) => (list ?? []).filter(playable).map(toTrack);

const toArtist = (u: AUser): WorldArtistDTO => ({
  id: u.id, handle: u.handle, name: (u.name || u.handle).slice(0, 200), avatarUrl: pick(u.profile_picture, "480x480", "1000x1000", "150x150") ?? art(u.id),
  coverUrl: pick(u.cover_photo, "2000x", "640x"), bio: u.bio?.slice(0, 1000) || null, followers: u.follower_count ?? 0, trackCount: u.track_count ?? 0,
  verified: !!u.is_verified, url: `https://audius.co/${encodeURIComponent(u.handle)}`,
});

const toPlaylist = (p: APlaylist): WorldPlaylistDTO => ({
  id: p.id, name: p.playlist_name.slice(0, 200), description: p.description?.slice(0, 1000) || null, artworkUrl: pick(p.artwork, "480x480", "1000x1000", "150x150") ?? art(p.id),
  owner: { id: p.user?.id ?? "", name: p.user?.name ?? "" }, trackCount: p.track_count ?? 0, isAlbum: !!p.is_album, plays: p.total_play_count ?? null,
  url: page(p.permalink, "https://audius.co"),
});
const playlists = (list: APlaylist[] | null | undefined) => (list ?? []).filter((p) => !p.is_private && !p.is_delete && (p.track_count ?? 0) > 0).map(toPlaylist);

/** Unique artists from a track list, keeping order. */
const artistsOf = (list: ATrack[]) => {
  const seen = new Map<string, AUser>();
  for (const t of list) if (t.user && !seen.has(t.user.id) && !t.user.is_deactivated) seen.set(t.user.id, t.user);
  return [...seen.values()].map(toArtist);
};

// ── public functions ─────────────────────────────────────────────
export type TrendingTime = "week" | "month" | "allTime";
const ID = /^[A-Za-z0-9]{1,32}$/;
const checkId = (id: string) => { if (!ID.test(id)) throw notFound(); return id; };

export function trending(genre: string | null, time: TrendingTime = "week", limit = 50) {
  return cached(`trending:${genre}:${time}:${limit}`, 900, async () => tracks(await audius<ATrack[]>("/tracks/trending", { genre: genre ?? undefined, time, limit })));
}

export async function home() {
  return cached("home", 900, async (degraded) => {
    const [top, under, lists, people] = await Promise.all([
      audius<ATrack[]>("/tracks/trending", { time: "week", limit: 50 }),
      audius<ATrack[]>("/tracks/trending/underground", { limit: 30 }).catch(() => { degraded(); return [] as ATrack[]; }),
      audius<APlaylist[]>("/playlists/trending", { time: "week", limit: 20 }).catch(() => { degraded(); return [] as APlaylist[]; }),
      audius<AUser[]>("/users/top", { limit: 20 }).catch(() => { degraded(); return [] as AUser[]; }),
    ]);
    const featured = people.filter((u) => !u.is_deactivated && (u.track_count ?? 0) > 0).map(toArtist);
    return {
      trending: tracks(top),
      underground: tracks(under),
      playlists: playlists(lists),
      // Artists behind this week's charts first, then the network's most-followed.
      artists: [...artistsOf(top.filter(playable)), ...featured].filter((a, i, all) => all.findIndex((b) => b.id === a.id) === i).slice(0, 24),
    };
  });
}

export async function search(q: string) {
  const query = q.trim().slice(0, 120);
  return cached(`search:${query.toLowerCase()}`, 600, async (degraded) => {
    const [t, a, p] = await Promise.all([
      audius<ATrack[]>("/tracks/search", { query, limit: 30 }),
      audius<AUser[]>("/users/search", { query, limit: 12 }).catch(() => { degraded(); return [] as AUser[]; }),
      audius<APlaylist[]>("/playlists/search", { query, limit: 12 }).catch(() => { degraded(); return [] as APlaylist[]; }),
    ]);
    return { tracks: tracks(t), artists: a.filter((u) => !u.is_deactivated).map(toArtist), playlists: playlists(p) };
  });
}

export async function artist(id: string) {
  checkId(id);
  return cached(`artist:${id}`, 900, async (degraded) => {
    const u = await audius<AUser>(`/users/${id}`);
    if (!u || u.is_deactivated) throw notFound("Artist");
    const [t, albums, lists] = await Promise.all([
      audius<ATrack[]>(`/users/${id}/tracks`, { limit: 50 }).catch(() => { degraded(); return [] as ATrack[]; }),
      audius<APlaylist[]>(`/users/${id}/albums`, { limit: 20 }).catch(() => { degraded(); return [] as APlaylist[]; }),
      audius<APlaylist[]>(`/users/${id}/playlists`, { limit: 20 }).catch(() => { degraded(); return [] as APlaylist[]; }),
    ]);
    const all = tracks(t);
    const popular = [...all].sort((a, b) => (b.plays ?? 0) - (a.plays ?? 0));
    return { artist: toArtist(u), popular: popular.slice(0, 20), latest: all.slice(0, 20), albums: playlists(albums), playlists: playlists(lists) };
  });
}

/** Artists Audius considers similar to `id` (by shared listeners). */
export async function relatedArtists(id: string, limit = 8) {
  checkId(id);
  return cached(`related:${id}:${limit}`, 3600, async () =>
    (await audius<AUser[]>(`/users/${id}/related`, { limit }).catch(() => [] as AUser[])).filter((u) => !u.is_deactivated && (u.track_count ?? 0) > 0).map(toArtist));
}

export async function playlist(id: string) {
  checkId(id);
  return cached(`playlist:${id}`, 900, async () => {
    const [p] = await audius<APlaylist[]>(`/playlists/${id}`);
    if (!p || p.is_private || p.is_delete) throw notFound("Playlist");
    const t = await audius<ATrack[]>(`/playlists/${id}/tracks`);
    return { playlist: toPlaylist(p), tracks: tracks(t) };
  });
}

/** Single Audius track from an audius.co page URL (for saving to the library). */
export async function resolveAudius(pageUrl: string): Promise<WorldTrackDTO> {
  const qs = new URLSearchParams({ app_name: APP, url: pageUrl });
  let res: Response;
  try {
    res = await fetch(`${AUDIUS}/resolve?${qs}`, { redirect: "manual", signal: AbortSignal.timeout(8000) });
  } catch {
    throw new ApiError(502, "Couldn't reach Audius. Try again in a moment.", "upstream");
  }
  const m = /^\/v1\/tracks\/([A-Za-z0-9]+)(\?|$)/.exec(res.headers.get("location") ?? "");
  if (!m) throw new ApiError(404, "That Audius link isn't a public track.", "not_found");
  const t = await audius<ATrack>(`/tracks/${m[1]}`);
  if (!t || !playable(t)) throw new ApiError(400, "That Audius track can't be streamed (it may be private, removed or paid).", "unplayable");
  return toTrack(t);
}

// ── YouTube as a music source (official Data API v3) ─────────────
// Videos are presented as songs (cleaned title/artist, square artwork) and always play in
// YouTube's official embedded player. Costs per call: videos/channels/playlistItems 1 unit,
// search 100 units; the free quota is 10,000 units a day, so searches are budgeted below.
const YT = "https://www.googleapis.com/youtube/v3";
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
interface YtVideo {
  id?: string;
  snippet?: { title?: string; channelTitle?: string; channelId?: string; categoryId?: string; liveBroadcastContent?: string };
  contentDetails?: { duration?: string };
  status?: { embeddable?: boolean; privacyStatus?: string };
  statistics?: { viewCount?: string };
  topicDetails?: { topicCategories?: string[] };
}
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const isoDuration = (d = "") => {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(d);
  return m ? (((Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0)) * 60 + Number(m[3] ?? 0)) * 60 + Number(m[4] ?? 0)) * 1000 : 0;
};
export const youtubeArtwork = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

async function yt<T>(path: string, params: Record<string, string>): Promise<T> {
  if (!env.youtubeApiKey) throw new ApiError(501, "YouTube isn't configured on this server.", "not_configured");
  let res: Response;
  try {
    res = await fetch(`${YT}/${path}?${new URLSearchParams({ ...params, key: env.youtubeApiKey })}`, { signal: AbortSignal.timeout(8000) });
  } catch {
    throw new ApiError(502, "Couldn't reach YouTube. Try again in a moment.", "upstream");
  }
  if (res.status === 403) throw new ApiError(503, "YouTube's daily limit for this server has been reached. Try again tomorrow.", "quota");
  if (!res.ok) throw new ApiError(res.status === 404 ? 404 : 502, "YouTube couldn't answer that request.", "upstream");
  return (await res.json()) as T;
}

/** A playable song from a video, or null if it can't be embedded or isn't a finished upload. */
function videoToSong(v: YtVideo): WorldTrackDTO | null {
  if (!v.id || !YT_ID.test(v.id) || v.status?.embeddable === false || v.status?.privacyStatus === "private") return null;
  if (v.snippet?.liveBroadcastContent && v.snippet.liveBroadcastContent !== "none") return null;
  const durationMs = isoDuration(v.contentDetails?.duration);
  if (!durationMs) return null;
  const { title, artist } = cleanMusicTitle(decode(v.snippet?.title ?? "Untitled"), decode(v.snippet?.channelTitle ?? "YouTube"));
  const channel = v.snippet?.channelId && CHANNEL_ID.test(v.snippet.channelId) ? v.snippet.channelId : null;
  return {
    provider: "youtube", id: v.id, title: title.slice(0, 300), artist: artist.slice(0, 200), artistId: channel, artworkUrl: youtubeArtwork(v.id),
    durationMs, genre: youtubeTopicGenre(v.topicDetails?.topicCategories), mood: null, bpm: null, musicalKey: null, plays: v.statistics?.viewCount ? Number(v.statistics.viewCount) : null,
    url: `https://music.youtube.com/watch?v=${v.id}`,
  };
}

/** Full details for up to 50 videos per call (1 unit). Keeps input order; drops unplayable ones. */
async function videos(ids: string[], musicOnly = false): Promise<WorldTrackDTO[]> {
  const out: WorldTrackDTO[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50).filter((x) => YT_ID.test(x));
    if (!chunk.length) continue;
    const data = await yt<{ items?: YtVideo[] }>("videos", { part: "snippet,contentDetails,status,statistics,topicDetails", id: chunk.join(","), maxResults: "50" });
    const byId = new Map((data.items ?? []).map((v) => [v.id, v]));
    for (const id of chunk) {
      const v = byId.get(id);
      if (!v || (musicOnly && v.snippet?.categoryId !== "10")) continue;
      const song = videoToSong(v);
      if (song) out.push(song);
    }
  }
  return out;
}

/** Most popular music in a region, or null when no API key is configured. */
export async function youtubeChart(region: string): Promise<WorldTrackDTO[] | null> {
  if (!env.youtubeApiKey) return null;
  const regionCode = /^[A-Z]{2}$/.test(region) ? region : "US";
  return cached(`yt-chart:${regionCode}`, 3600, async (degraded) => {
    try {
      const data = await yt<{ items?: YtVideo[] }>("videos", { part: "snippet,contentDetails,status,statistics,topicDetails", chart: "mostPopular", videoCategoryId: "10", regionCode, maxResults: "50" });
      return (data.items ?? []).map(videoToSong).filter((x): x is WorldTrackDTO => !!x);
    } catch {
      degraded(); // retry after a minute instead of showing no chart for an hour
      return [];
    }
  });
}

// YouTube allows about 100 searches a day per project (its own quota bucket, reset at midnight
// Pacific time). Keep a budget below that, counted across restarts, so searching stays possible
// all day; charts, songs and artist pages use the regular quota and keep working regardless.
const SEARCH_BUDGET = Number(process.env.YOUTUBE_SEARCHES_PER_DAY) || 80;
const quotaDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
let budget = { day: "", used: 0 };
const budgetLoaded = diskGet<{ day: string; used: number }>("yt-search-budget").then((saved) => {
  if (saved && saved.value.day === quotaDay()) budget = { day: saved.value.day, used: Math.max(saved.value.used, budget.day === saved.value.day ? budget.used : 0) };
});
const currentBudget = () => {
  const day = quotaDay();
  if (budget.day !== day) budget = { day, used: 0 };
  return budget;
};
export const youtubeSearchAvailable = () => !!env.youtubeApiKey && currentBudget().used < SEARCH_BUDGET;
/** New YouTube searches this server can still make today. */
export const youtubeSearchesLeft = () => (env.youtubeApiKey ? Math.max(0, SEARCH_BUDGET - currentBudget().used) : 0);
async function spendSearch() {
  const b = currentBudget();
  b.used++;
  await diskSet("yt-search-budget", b, 2 * 86_400_000);
}

/** YouTube songs for a query (search + details, kept 24 h). Empty when the daily budget is spent. */
export async function youtubeSearch(q: string, allowNew: () => boolean = () => true): Promise<WorldTrackDTO[]> {
  const query = q.trim().slice(0, 120);
  const key = `yt-search:${query.toLowerCase()}`;
  const known = await peek<WorldTrackDTO[]>(key);
  if (known) return known;
  await budgetLoaded.catch(() => undefined);
  if (!youtubeSearchAvailable() || !allowNew()) return [];
  await spendSearch();
  return cached(key, 24 * 3600, async () => {
    const data = await yt<{ items?: { id?: { videoId?: string } }[] }>("search", { part: "id", type: "video", videoCategoryId: "10", videoEmbeddable: "true", maxResults: "25", q: query });
    return videos((data.items ?? []).map((i) => i.id?.videoId ?? ""));
  }, { persist: true });
}

/**
 * Popular recent music for a YouTube Music genre: the most-viewed music videos of the last four
 * months for YouTube's official topic (or a few words). One search, kept for two days and shared
 * by everyone. `limited` = today's search budget is spent and nothing is cached yet.
 */
/**
 * Popular recent music for a YouTube topic or keywords: one search (of the ~100 a day), most-viewed
 * videos of the last four months, kept two days on disk. `limited` when today's searches are spent.
 */
async function youtubePopular(key: string, query: { topicId?: string; q?: string }, maxMs: number): Promise<{ tracks: WorldTrackDTO[]; limited: boolean }> {
  const known = await peek<WorldTrackDTO[]>(key);
  if (known) return { tracks: known, limited: false };
  await budgetLoaded.catch(() => undefined);
  if (!youtubeSearchAvailable()) return { tracks: [], limited: true };
  await spendSearch();
  const since = new Date(Date.now() - 120 * 86_400_000);
  since.setUTCHours(0, 0, 0, 0);
  const tracks = await cached(key, 2 * 86_400, async (degraded) => {
    try {
      const data = await yt<{ items?: { id?: { videoId?: string } }[] }>("search", {
        part: "id", type: "video", videoCategoryId: "10", videoEmbeddable: "true", maxResults: "50", order: "viewCount",
        publishedAfter: since.toISOString(), ...(query.topicId ? { topicId: query.topicId } : { q: query.q ?? "" }),
      });
      return (await videos((data.items ?? []).map((i) => i.id?.videoId ?? ""), true)).filter((t) => t.durationMs <= maxMs);
    } catch {
      degraded();
      return [];
    }
  }, { persist: true });
  return { tracks, limited: false };
}

export async function youtubeGenre(slug: string): Promise<{ genre: YoutubeGenre; tracks: WorldTrackDTO[]; limited: boolean }> {
  const genre = youtubeGenreFromSlug(slug);
  if (!genre) throw notFound("Genre");
  if (!env.youtubeApiKey) throw new ApiError(501, "YouTube isn't configured on this server.", "not_configured");
  const r = await youtubePopular(`yt-genre:${genre.slug}`, genre.topicId ? { topicId: genre.topicId } : { q: genre.q ?? genre.name }, 12 * 60_000);
  return { genre, ...r };
}

/** A Discover scene on YouTube (null when the server has no YouTube key). */
export async function youtubeScene(slug: string): Promise<{ tracks: WorldTrackDTO[]; limited: boolean } | null> {
  const scene = sceneBySlug(slug);
  if (!scene) throw notFound("Scene");
  if (!env.youtubeApiKey) return null;
  return youtubePopular(`yt-scene:${scene.slug}`, { q: scene.youtube }, (scene.maxMinutes ?? 12) * 60_000);
}

/** A Discover scene on Audius: the genre's monthly chart, or the most-played search results. */
export async function audiusScene(slug: string): Promise<WorldTrackDTO[]> {
  const scene = sceneBySlug(slug);
  if (!scene) throw notFound("Scene");
  if (scene.audius.genre) return (await trending(scene.audius.genre, "month", 40)).slice(0, 30);
  const found = await search(scene.audius.q ?? scene.name);
  return [...found.tracks].sort((a, b) => (b.plays ?? 0) - (a.plays ?? 0)).slice(0, 30);
}

/** Rising artists: the people behind Audius's underground chart. */
export async function risingArtists(): Promise<WorldArtistDTO[]> {
  return cached("rising-artists", 1800, async () => {
    const under = await audius<ATrack[]>("/tracks/trending/underground", { limit: 50 });
    return artistsOf(under.filter(playable)).slice(0, 20);
  });
}

/** Countries whose YouTube Music charts are offered next to the visitor's own (1 unit each, cached 1 h). */
export const CHART_REGIONS = ["US", "GB", "MX", "BR", "KR", "JP", "FR", "CO"] as const;

/** A YouTube channel as an artist page: popular and latest music uploads (about 3 units, cached 1 h). */
export async function youtubeArtist(channelId: string) {
  if (!CHANNEL_ID.test(channelId)) throw notFound("Artist");
  return cached(`yt-artist:${channelId}`, 3600, async () => {
    const ch = await yt<{ items?: { id: string; snippet?: { title?: string; description?: string; thumbnails?: Record<string, { url?: string }> }; statistics?: { subscriberCount?: string; videoCount?: string; hiddenSubscriberCount?: boolean }; contentDetails?: { relatedPlaylists?: { uploads?: string } } }[] }>(
      "channels", { part: "snippet,statistics,contentDetails", id: channelId },
    );
    const c = ch.items?.[0];
    if (!c) throw notFound("Artist");
    const uploads = c.contentDetails?.relatedPlaylists?.uploads;
    const items = uploads ? await yt<{ items?: { contentDetails?: { videoId?: string } }[] }>("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "50" }).catch(() => ({ items: [] })) : { items: [] };
    const latest = await videos((items.items ?? []).map((i) => i.contentDetails?.videoId ?? ""), true);
    const thumb = c.snippet?.thumbnails;
    const name = cleanMusicTitle("x", decode(c.snippet?.title ?? "YouTube")).artist;
    const artist: WorldArtistDTO = {
      id: c.id, handle: c.id, name, avatarUrl: https(thumb?.high?.url) ?? https(thumb?.medium?.url) ?? https(thumb?.default?.url) ?? art(c.id),
      coverUrl: null,
      bio: c.snippet?.description?.slice(0, 1000) || null, followers: c.statistics?.hiddenSubscriberCount ? 0 : Number(c.statistics?.subscriberCount ?? 0),
      trackCount: latest.length, verified: false, url: `https://music.youtube.com/channel/${c.id}`,
    };
    return { artist, popular: [...latest].sort((a, b) => (b.plays ?? 0) - (a.plays ?? 0)).slice(0, 20), latest: latest.slice(0, 20), albums: [] as WorldPlaylistDTO[], playlists: [] as WorldPlaylistDTO[] };
  });
}

// ── persistence: verified metadata shared by playlists, plays and follows ──

export const worldRowToDTO = (r: WorldTrack): WorldTrackDTO => ({
  provider: r.provider as WorldTrackDTO["provider"], id: r.externalId, title: r.title, artist: r.artist, artistId: r.artistId,
  artworkUrl: r.artworkUrl, durationMs: r.durationMs, genre: r.genre, mood: null, bpm: null, musicalKey: null, plays: null, url: r.url,
});

/** Fetches an item's metadata from the provider itself, so clients can't store arbitrary titles or URLs. */
export async function verifyWorld(provider: "audius" | "youtube", id: string): Promise<WorldTrackDTO> {
  if (provider === "audius") {
    checkId(id);
    return cached(`track:${id}`, 3600, async () => {
      const t = await audius<ATrack>(`/tracks/${id}`);
      if (!t || !playable(t)) throw new ApiError(400, "That Audius track can't be streamed (it may be private, removed or paid).", "unplayable");
      return toTrack(t);
    });
  }
  if (!YT_ID.test(id)) throw notFound("Song");
  return cached(`yt:${id}`, 3600, async () => {
    if (env.youtubeApiKey) {
      const [song] = await videos([id]);
      if (!song) throw new ApiError(400, "That YouTube song can't be played here (it may be private, live or not embeddable).", "unplayable");
      return song;
    }
    // Without an API key: oEmbed metadata (no duration).
    const item = await resolveExternal(`https://www.youtube.com/watch?v=${id}`);
    const { title, artist } = cleanMusicTitle(item.title, item.author);
    return { provider: "youtube", id, title, artist, artistId: null, artworkUrl: youtubeArtwork(id), durationMs: 0, genre: null, mood: null, bpm: null, musicalKey: null, plays: null, url: item.url } satisfies WorldTrackDTO;
  });
}

/** Fetches many YouTube songs at once (50 per unit of quota) so later per-song checks hit the cache. */
export async function prefetchYoutube(ids: string[]) {
  const todo = [...new Set(ids)].filter((id) => YT_ID.test(id) && !cache.has(`yt:${id}`));
  if (!todo.length || !env.youtubeApiKey) return;
  const songs = await videos(todo).catch(() => [] as WorldTrackDTO[]);
  for (const s of songs) cache.set(`yt:${s.id}`, { at: Date.now(), ttl: 3600_000, value: s });
}

/** Verifies and stores (or refreshes) world items; returns their row ids in input order. */
export async function upsertWorld(refs: { provider: "audius" | "youtube"; id: string }[]): Promise<string[]> {
  const unique = [...new Map(refs.map((r) => [`${r.provider}:${r.id}`, r])).values()];
  const verified = new Map<string, string>();
  for (let i = 0; i < unique.length; i += 8) {
    await Promise.all(unique.slice(i, i + 8).map(async (r) => {
      const t = await verifyWorld(r.provider, r.id);
      const data = { title: t.title, artist: t.artist, artistId: t.artistId, artworkUrl: t.artworkUrl, durationMs: t.durationMs, genre: t.genre, url: t.url };
      const row = await prisma.worldTrack.upsert({ where: { provider_externalId: { provider: r.provider, externalId: r.id } }, create: { provider: r.provider, externalId: r.id, ...data }, update: data });
      verified.set(`${r.provider}:${r.id}`, row.id);
    }));
  }
  return refs.map((r) => verified.get(`${r.provider}:${r.id}`)!);
}

// ── world radio ──────────────────────────────────────────────────
const TIMES: TrendingTime[] = ["week", "month", "allTime"];
function seededShuffle<T>(arr: T[], seed: number): T[] {
  const a = [...arr];
  let x = seed || 1;
  for (let i = a.length - 1; i > 0; i--) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    const j = x % (i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) >>> 0;

/**
 * An endless station from an Audius track, artist or genre. Each round mixes the seed's genre
 * charts (rotating week → month → all time) with the artist's own tracks, minus `exclude`.
 */
export async function radio(type: "track" | "artist" | "genre" | "youtube", id: string, round: number, exclude: Set<string>): Promise<WorldTrackDTO[]> {
  if (type === "youtube") {
    // YouTube has no "related songs" API any more: continue with the region's top songs.
    const chart = (await youtubeChart(id)) ?? [];
    return seededShuffle(chart, hash(`yt:${id}:${round}`)).filter((t) => !exclude.has(t.id)).slice(0, 25);
  }
  return audiusRadio(type, id, round, exclude);
}

/**
 * An endless YouTube Music station from a song, an artist (channel) or a genre. YouTube has no
 * "related songs" API any more, so each round mixes the artist's own uploads, the genre's popular
 * songs and the listener's country chart (1 song in 3 from each when available), minus `exclude`.
 */
export async function youtubeRadio(type: "song" | "artist" | "genre", id: string, region: string, round: number, exclude: Set<string>): Promise<WorldTrackDTO[]> {
  let seed: WorldTrackDTO | null = null;
  let channel: string | null = null;
  let genre: YoutubeGenre | null = null;
  if (type === "song") {
    seed = await verifyWorld("youtube", id);
    channel = seed.artistId;
    genre = youtubeGenreFor(seed.genre);
  } else if (type === "artist") {
    channel = id;
  } else {
    genre = youtubeGenreFromSlug(id);
    if (!genre) throw notFound("Genre");
  }
  const [own, byGenre, chart] = await Promise.all([
    channel ? youtubeArtist(channel).then((a) => [...a.popular, ...a.latest]).catch(() => [] as WorldTrackDTO[]) : Promise.resolve([] as WorldTrackDTO[]),
    genre ? youtubeGenre(genre.slug).then((g) => g.tracks).catch(() => [] as WorldTrackDTO[]) : Promise.resolve([] as WorldTrackDTO[]),
    youtubeChart(region).then((c) => c ?? []).catch(() => [] as WorldTrackDTO[]),
  ]);
  if (type === "artist" && !genre) {
    const counts = new Map<string, number>();
    for (const t of own) if (t.genre) counts.set(t.genre, (counts.get(t.genre) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const g = youtubeGenreFor(top);
    if (g) byGenre.push(...await youtubeGenre(g.slug).then((x) => x.tracks).catch(() => [] as WorldTrackDTO[]));
  }
  const fresh = (list: WorldTrackDTO[], salt: string) =>
    seededShuffle(list.filter((t) => !exclude.has(t.id) && t.id !== seed?.id && t.durationMs <= 12 * 60_000), hash(`${salt}:${type}:${id}:${round}`));
  const pools = [fresh(own, "own"), fresh(byGenre, "genre"), fresh(chart, "chart")];
  const out: WorldTrackDTO[] = seed && round === 0 ? [seed] : [];
  const seen = new Set(out.map((t) => t.id));
  for (let turn = 0; out.length < 25 && pools.some((p) => p.length); turn++) {
    const next = pools[turn % 3]!.shift();
    if (next && !seen.has(next.id)) { seen.add(next.id); out.push(next); }
  }
  return out;
}

async function audiusRadio(type: "track" | "artist" | "genre", id: string, round: number, exclude: Set<string>): Promise<WorldTrackDTO[]> {
  let genre: string | null = null;
  let artistId: string | null = null;
  let seed: WorldTrackDTO | null = null;
  if (type === "track") {
    seed = await verifyWorld("audius", id);
    genre = seed.genre;
    artistId = seed.artistId;
  } else if (type === "artist") {
    const a = await artist(id);
    artistId = id;
    const counts = new Map<string, number>();
    for (const t of a.popular) if (t.genre) counts.set(t.genre, (counts.get(t.genre) ?? 0) + 1);
    genre = [...counts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
  } else {
    genre = id;
  }
  const time = TIMES[round % TIMES.length]!;
  const [chart, own] = await Promise.all([
    trending(genre, time).catch(() => [] as WorldTrackDTO[]),
    artistId ? artist(artistId).then((a) => a.popular).catch(() => [] as WorldTrackDTO[]) : Promise.resolve([] as WorldTrackDTO[]),
  ]);
  const pool = seededShuffle(chart, hash(`${type}:${id}:${round}`)).filter((t) => !exclude.has(t.id) && t.id !== seed?.id);
  const mine = seededShuffle(own, hash(`own:${id}:${round}`)).filter((t) => !exclude.has(t.id) && t.id !== seed?.id);
  // Roughly one track by the seed artist for every three from the genre.
  const out: WorldTrackDTO[] = seed && round === 0 ? [seed] : [];
  while (out.length < 25 && (pool.length || mine.length)) {
    const next = (out.length % 4 === 1 && mine.length) || !pool.length ? mine.shift() : pool.shift();
    if (next && !out.some((t) => t.id === next.id)) out.push(next);
  }
  return out;
}

/** Latest songs from the world-catalog artists a user follows (newest follows first). */
export async function newFromFollowed(userId: string, opts: { audius?: boolean } = {}): Promise<WorldTrackDTO[]> {
  const follows = await prisma.worldFollow.findMany({ where: { userId, ...(opts.audius === false ? { provider: "youtube" } : {}) }, orderBy: { createdAt: "desc" }, take: 30 });
  const lists = await Promise.all(follows.map((f) =>
    (f.provider === "youtube" ? (env.youtubeApiKey ? youtubeArtist(f.artistId) : Promise.reject(new Error("no key"))) : artist(f.artistId))
      .then((a) => a.latest.slice(0, 4))
      .catch(() => [] as WorldTrackDTO[])));
  // Interleave so one prolific artist doesn't fill the shelf.
  const out: WorldTrackDTO[] = [];
  for (let i = 0; i < 4; i++) for (const l of lists) if (l[i]) out.push(l[i]!);
  return out.slice(0, 40);
}
