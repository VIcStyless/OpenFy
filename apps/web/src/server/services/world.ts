// SPDX-License-Identifier: AGPL-3.0-only
// The world catalog (see packages/shared/src/world.ts). Talks to two public, documented APIs:
//   • Audius (https://docs.audius.org) — no key needed; its API offers streaming to third-party
//     apps. Gated (paid/premium) tracks are filtered out; we never try to unlock them.
//   • YouTube Data API v3 — only with YOUTUBE_API_KEY; videos play in YouTube's official player.
// Only metadata passes through this server, and responses are cached to be gentle on both APIs.
import "server-only";
import { prisma, type WorldTrack } from "@openfy/database";
import { type WorldArtistDTO, type WorldPlaylistDTO, type WorldTrackDTO } from "@openfy/shared";
import { env } from "../env";
import { ApiError, notFound } from "../http";
import { resolveExternal, searchYouTube } from "./external";

const AUDIUS = "https://api.audius.co/v1";
const APP = "OpenFy";

// ── tiny TTL cache ───────────────────────────────────────────────
const cache = new Map<string, { at: number; ttl: number; value: unknown }>();
async function cached<T>(key: string, ttlSec: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value as T;
  const value = await fn();
  if (cache.size > 800) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), ttl: ttlSec * 1000, value });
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
  return cached("home", 900, async () => {
    const [top, under, lists, people] = await Promise.all([
      audius<ATrack[]>("/tracks/trending", { time: "week", limit: 50 }),
      audius<ATrack[]>("/tracks/trending/underground", { limit: 30 }).catch(() => [] as ATrack[]),
      audius<APlaylist[]>("/playlists/trending", { time: "week", limit: 20 }).catch(() => [] as APlaylist[]),
      audius<AUser[]>("/users/top", { limit: 20 }).catch(() => [] as AUser[]),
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
  return cached(`search:${query.toLowerCase()}`, 600, async () => {
    const [t, a, p] = await Promise.all([
      audius<ATrack[]>("/tracks/search", { query, limit: 30 }),
      audius<AUser[]>("/users/search", { query, limit: 12 }).catch(() => [] as AUser[]),
      audius<APlaylist[]>("/playlists/search", { query, limit: 12 }).catch(() => [] as APlaylist[]),
    ]);
    return { tracks: tracks(t), artists: a.filter((u) => !u.is_deactivated).map(toArtist), playlists: playlists(p) };
  });
}

export async function artist(id: string) {
  checkId(id);
  return cached(`artist:${id}`, 900, async () => {
    const u = await audius<AUser>(`/users/${id}`);
    if (!u || u.is_deactivated) throw notFound("Artist");
    const [t, albums, lists] = await Promise.all([
      audius<ATrack[]>(`/users/${id}/tracks`, { limit: 50 }).catch(() => [] as ATrack[]),
      audius<APlaylist[]>(`/users/${id}/albums`, { limit: 20 }).catch(() => [] as APlaylist[]),
      audius<APlaylist[]>(`/users/${id}/playlists`, { limit: 20 }).catch(() => [] as APlaylist[]),
    ]);
    const all = tracks(t);
    const popular = [...all].sort((a, b) => (b.plays ?? 0) - (a.plays ?? 0));
    return { artist: toArtist(u), popular: popular.slice(0, 20), latest: all.slice(0, 20), albums: playlists(albums), playlists: playlists(lists) };
  });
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

// ── YouTube music charts (official Data API) ─────────────────────
interface YtVideos {
  items?: { id?: string; snippet?: { title?: string; channelTitle?: string; channelId?: string }; contentDetails?: { duration?: string }; status?: { embeddable?: boolean }; statistics?: { viewCount?: string } }[];
}
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const isoDuration = (d = "") => {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(d);
  return m ? ((Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60 + Number(m[3] ?? 0)) * 1000 : 0;
};

/** Most popular music videos in a region, or null when no API key is configured. */
export async function youtubeChart(region: string): Promise<WorldTrackDTO[] | null> {
  if (!env.youtubeApiKey) return null;
  const regionCode = /^[A-Z]{2}$/.test(region) ? region : "US";
  return cached(`yt-chart:${regionCode}`, 3600, async () => {
    const params = new URLSearchParams({ part: "snippet,contentDetails,status,statistics", chart: "mostPopular", videoCategoryId: "10", regionCode, maxResults: "30", key: env.youtubeApiKey });
    let res: Response;
    try {
      res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`, { signal: AbortSignal.timeout(8000) });
    } catch {
      return [];
    }
    if (!res.ok) return [];
    const data = (await res.json()) as YtVideos;
    return (data.items ?? [])
      .filter((v) => v.id && /^[A-Za-z0-9_-]{11}$/.test(v.id) && v.status?.embeddable !== false)
      .map((v): WorldTrackDTO => ({
        provider: "youtube", id: v.id!, title: decode(v.snippet?.title ?? "Untitled"), artist: decode(v.snippet?.channelTitle ?? "YouTube"), artistId: null,
        artworkUrl: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, durationMs: isoDuration(v.contentDetails?.duration), genre: null, mood: null, bpm: null, musicalKey: null,
        plays: v.statistics?.viewCount ? Number(v.statistics.viewCount) : null, url: `https://www.youtube.com/watch?v=${v.id}`,
      }));
  });
}

/** YouTube search results in the world-catalog shape (needs the API key). */
export async function youtubeSearch(q: string): Promise<WorldTrackDTO[]> {
  const items = await searchYouTube(q);
  return items.map((i) => ({
    provider: "youtube", id: i.externalId, title: i.title, artist: i.author, artistId: null, artworkUrl: i.thumbnailUrl, durationMs: 0,
    genre: null, mood: null, bpm: null, musicalKey: null, plays: null, url: i.url,
  }));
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
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) throw notFound("Video");
  return cached(`yt:${id}`, 3600, async () => {
    const item = await resolveExternal(`https://www.youtube.com/watch?v=${id}`);
    return { provider: "youtube", id, title: item.title, artist: item.author, artistId: null, artworkUrl: item.thumbnailUrl, durationMs: 0, genre: null, mood: null, bpm: null, musicalKey: null, plays: null, url: item.url } satisfies WorldTrackDTO;
  });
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
export async function radio(type: "track" | "artist" | "genre", id: string, round: number, exclude: Set<string>): Promise<WorldTrackDTO[]> {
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

/** Latest tracks from the Audius artists a user follows (newest artists first). */
export async function newFromFollowed(userId: string): Promise<WorldTrackDTO[]> {
  const follows = await prisma.worldFollow.findMany({ where: { userId, provider: "audius" }, orderBy: { createdAt: "desc" }, take: 30 });
  const lists = await Promise.all(follows.map((f) => artist(f.artistId).then((a) => a.latest.slice(0, 4)).catch(() => [] as WorldTrackDTO[])));
  // Interleave so one prolific artist doesn't fill the shelf.
  const out: WorldTrackDTO[] = [];
  for (let i = 0; i < 4; i++) for (const l of lists) if (l[i]) out.push(l[i]!);
  return out.slice(0, 40);
}
