// SPDX-License-Identifier: AGPL-3.0-only
// SoundCloud through its official public API (https://developers.soundcloud.com/docs/api/guide):
// search, creators, playlists and related tracks, mapped to OpenFy's shapes. Songs play only in
// SoundCloud's official embedded player (Widget API), never through OpenFy's engine, and never in
// the same queue as other sources (SoundCloud's API terms). Pure helpers: no network here.

export type SoundCloudAccess = "playable" | "preview" | "blocked";

export interface SoundCloudUserDTO {
  provider: "soundcloud";
  urn: string;
  username: string;
  avatarUrl: string;
  /** Public profile on soundcloud.com. */
  url: string;
  followers: number | null;
  trackCount: number | null;
  city: string | null;
  country: string | null;
}

export interface SoundCloudTrackDTO {
  provider: "soundcloud";
  /** soundcloud:tracks:123 */
  urn: string;
  /** What the official widget plays: https://api.soundcloud.com/tracks/123 (also the saved-item id). */
  id: string;
  title: string;
  /** The credited artist: the uploader, or the artist the uploader named in the track's metadata. */
  artist: string;
  uploader: { urn: string; username: string; avatarUrl: string; url: string };
  /** Large artwork (500×500) or "" when the track has none. */
  artworkUrl: string;
  durationMs: number;
  genre: string | null;
  tags: string[];
  plays: number | null;
  likes: number | null;
  reposts: number | null;
  bpm: number | null;
  createdAt: string | null;
  /** The track's page on soundcloud.com (attribution backlink). */
  url: string;
  /** "playable": the full track; "preview": a short preview only; "blocked": not playable here. */
  access: SoundCloudAccess;
}

export interface SoundCloudPlaylistDTO {
  provider: "soundcloud";
  urn: string;
  title: string;
  artworkUrl: string;
  owner: { urn: string; username: string; url: string };
  trackCount: number;
  durationMs: number;
  likes: number | null;
  url: string;
  kind: "playlist" | "album";
}

const URN = /^soundcloud:(tracks|users|playlists):(\d{1,20})$/;

export const isSoundCloudUrn = (v: string, kind?: "tracks" | "users" | "playlists") => {
  const m = URN.exec(v);
  return !!m && (!kind || m[1] === kind);
};

/** soundcloud:tracks:123 → https://api.soundcloud.com/tracks/123 (the widget's `url` parameter). */
export function soundCloudWidgetTrack(urn: string): string | null {
  const m = URN.exec(urn);
  return m && m[1] === "tracks" ? `https://api.soundcloud.com/tracks/${m[2]}` : null;
}

/** The widget track URL back to a URN (for items saved before the API integration). */
export function soundCloudUrnFromWidgetTrack(url: string): string | null {
  const m = /^https:\/\/api\.soundcloud\.com\/tracks\/(\d{1,20})$/.exec(url);
  return m ? `soundcloud:tracks:${m[1]}` : null;
}

const SNDCDN = /^https:\/\/[a-z0-9-]+\.sndcdn\.com\/[^\s"'<>]+$/i;

/**
 * Artwork at a given size. SoundCloud serves each image in several sizes on its CDN, named by a
 * suffix ("-large" is 100×100, "-t500x500" 500×500). Anything that isn't a SoundCloud CDN image is
 * dropped rather than shown.
 */
export function soundCloudArtwork(url: string | null | undefined, size: "t500x500" | "t300x300" | "large" = "t500x500"): string {
  if (!url || !SNDCDN.test(url)) return "";
  return url.replace(/-(large|t500x500|t300x300|crop|t67x67|badge|small|tiny|mini|original)\.(jpg|png)$/i, `-${size}.$2`);
}

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const https = (v: unknown) => (typeof v === "string" && /^https:\/\/(www\.|m\.)?soundcloud\.com\//.test(v) ? v.slice(0, 500) : "");

/** Splits SoundCloud's tag_list ('house "deep house" chill') into tags. */
export function soundCloudTags(tagList: unknown): string[] {
  if (typeof tagList !== "string" || !tagList.trim()) return [];
  const out: string[] = [];
  const re = /"([^"]+)"|(\S+)/g;
  for (let m = re.exec(tagList); m && out.length < 12; m = re.exec(tagList)) {
    const tag = (m[1] ?? m[2] ?? "").trim().slice(0, 40);
    if (tag && !out.some((t) => t.toLowerCase() === tag.toLowerCase())) out.push(tag);
  }
  return out;
}

export function mapSoundCloudUser(raw: unknown): SoundCloudUserDTO | null {
  const u = raw as Record<string, unknown> | null;
  if (!u || typeof u !== "object") return null;
  const urn = str(u.urn, 60);
  const url = https(u.permalink_url);
  if (!isSoundCloudUrn(urn, "users") || !url) return null;
  return {
    provider: "soundcloud",
    urn,
    username: str(u.username, 120) || "SoundCloud user",
    avatarUrl: soundCloudArtwork(str(u.avatar_url, 500), "t300x300"),
    url,
    followers: num(u.followers_count),
    trackCount: num(u.track_count),
    city: str(u.city, 80) || null,
    country: str(u.country, 80) || null,
  };
}

export function mapSoundCloudTrack(raw: unknown): SoundCloudTrackDTO | null {
  const t = raw as Record<string, unknown> | null;
  if (!t || typeof t !== "object") return null;
  const urn = str(t.urn, 60);
  const id = soundCloudWidgetTrack(urn);
  const url = https(t.permalink_url);
  const user = (t.user ?? {}) as Record<string, unknown>;
  if (!id || !url) return null;
  const access: SoundCloudAccess = t.access === "preview" || t.access === "blocked" ? t.access : "playable";
  const uploader = {
    urn: isSoundCloudUrn(str(user.urn, 60), "users") ? str(user.urn, 60) : "",
    username: str(user.username, 120) || "SoundCloud user",
    avatarUrl: soundCloudArtwork(str(user.avatar_url, 500), "t300x300"),
    url: https(user.permalink_url),
  };
  const credited = str(t.metadata_artist, 120).trim();
  return {
    provider: "soundcloud",
    urn,
    id,
    title: str(t.title, 300) || "Untitled",
    artist: credited || uploader.username,
    uploader,
    artworkUrl: soundCloudArtwork(str(t.artwork_url, 500)) || uploader.avatarUrl,
    durationMs: num(t.duration) ?? 0,
    genre: str(t.genre, 60).trim() || null,
    tags: soundCloudTags(t.tag_list),
    plays: num(t.playback_count),
    likes: num(t.favoritings_count) ?? num(t.likes_count),
    reposts: num(t.reposts_count),
    bpm: num(t.bpm) || null,
    createdAt: str(t.created_at, 40) || null,
    url,
    access,
  };
}

export function mapSoundCloudPlaylist(raw: unknown): SoundCloudPlaylistDTO | null {
  const p = raw as Record<string, unknown> | null;
  if (!p || typeof p !== "object") return null;
  const urn = str(p.urn, 60);
  const url = https(p.permalink_url);
  const user = (p.user ?? {}) as Record<string, unknown>;
  if (!isSoundCloudUrn(urn, "playlists") || !url) return null;
  return {
    provider: "soundcloud",
    urn,
    title: str(p.title, 300) || "Untitled",
    artworkUrl: soundCloudArtwork(str(p.artwork_url, 500)) || soundCloudArtwork(str(user.avatar_url, 500), "t300x300"),
    owner: { urn: str(user.urn, 60), username: str(user.username, 120) || "SoundCloud user", url: https(user.permalink_url) },
    trackCount: num(p.track_count) ?? 0,
    durationMs: num(p.duration) ?? 0,
    likes: num(p.likes_count),
    url,
    kind: p.playlist_type === "album" || p.set_type === "album" ? "album" : "playlist",
  };
}

/** Collection responses: `{ collection, next_href }` with linked partitioning, or a bare array. */
export function soundCloudCollection(raw: unknown, apiBase = "https://api.soundcloud.com"): { items: unknown[]; next: string | null } {
  if (Array.isArray(raw)) return { items: raw, next: null };
  const r = raw as { collection?: unknown; next_href?: unknown } | null;
  const items = Array.isArray(r?.collection) ? r!.collection : [];
  const next = typeof r?.next_href === "string" && r.next_href.startsWith(`${apiBase}/`) ? r.next_href : null;
  return { items, next };
}

/** "yyyy-mm-dd hh:mm:ss", the format of SoundCloud's created_at filters (UTC). */
export function soundCloudDate(d: Date): string {
  return d.toISOString().slice(0, 19).replace("T", " ");
}

/** Underground scenes for discovery: genre filter when SoundCloud has one, keywords otherwise. */
export interface SoundCloudScene { slug: string; name: string; genres?: string; q?: string }

export const SOUNDCLOUD_SCENES: SoundCloudScene[] = [
  { slug: "electronic", name: "Electronic", genres: "Electronic" },
  { slug: "house", name: "House", genres: "House,Deep House,Tech House" },
  { slug: "techno", name: "Techno", genres: "Techno" },
  { slug: "phonk", name: "Phonk", q: "phonk" },
  { slug: "brazilian-funk", name: "Brazilian funk", q: "funk brasileiro" },
  { slug: "funk", name: "Funk", genres: "Funk" },
  { slug: "trap", name: "Trap", genres: "Trap" },
  { slug: "hip-hop", name: "Hip-hop & Rap", genres: "Hip-hop & Rap,Hip Hop,Rap" },
  { slug: "hardtekk", name: "Hardtekk", q: "hardtekk" },
  { slug: "reggaeton", name: "Reggaeton", genres: "Reggaeton" },
  { slug: "drum-and-bass", name: "Drum & Bass", genres: "Drum & Bass" },
  { slug: "dubstep", name: "Dubstep", genres: "Dubstep" },
  { slug: "experimental", name: "Experimental", genres: "Experimental" },
  { slug: "remixes", name: "Remixes", q: "remix" },
  { slug: "dj-sets", name: "DJ sets", q: "dj set" },
  { slug: "lo-fi", name: "Lo-fi", q: "lofi" },
];

export const soundCloudScene = (slug: string) => SOUNDCLOUD_SCENES.find((s) => s.slug === slug) ?? null;

/** Sorting for result lists: SoundCloud's API ranks by relevance only, so other orders sort the page OpenFy received. */
export type SoundCloudSort = "relevance" | "plays" | "likes" | "newest" | "shortest" | "longest";

export function sortSoundCloud<T extends Pick<SoundCloudTrackDTO, "plays" | "likes" | "createdAt" | "durationMs">>(list: T[], sort: SoundCloudSort): T[] {
  if (sort === "relevance") return list;
  const time = (t: T) => (t.createdAt ? Date.parse(t.createdAt.replace(/\//g, "-").replace(" +0000", "Z").replace(" ", "T")) || 0 : 0);
  const by: Record<Exclude<SoundCloudSort, "relevance">, (a: T, b: T) => number> = {
    plays: (a, b) => (b.plays ?? -1) - (a.plays ?? -1),
    likes: (a, b) => (b.likes ?? -1) - (a.likes ?? -1),
    newest: (a, b) => time(b) - time(a),
    shortest: (a, b) => a.durationMs - b.durationMs,
    longest: (a, b) => b.durationMs - a.durationMs,
  };
  return [...list].sort(by[sort]);
}
