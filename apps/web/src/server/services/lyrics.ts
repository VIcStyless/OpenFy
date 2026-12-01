// SPDX-License-Identifier: AGPL-3.0-only
// Lyrics lookup for songs from any source through LRCLIB (https://lrclib.net), an open,
// community-maintained lyrics database with a public API and no key. Requests are made by the
// server (the listener's IP never reaches LRCLIB), deduplicated and cached in memory.
// Set LYRICS_PROVIDER=none to turn lookups off.
import "server-only";
import { APP_VERSION, REPO_URL, lyricsFromText, lyricsQueryTitle, parseLrc, primaryArtist, type LyricsDTO } from "@openfy/shared";
import { env } from "../env";

const BASE = "https://lrclib.net/api";
const UA = `OpenFy/${APP_VERSION} (+${REPO_URL})`;
const FOUND_TTL = 24 * 3600_000;
const MISSING_TTL = 6 * 3600_000;
const MAX_ENTRIES = 3000;

interface LrclibRecord {
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number | null;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

export interface LyricsQuery { title: string; artist: string; album?: string | null; durationSec?: number | null }

const cache = new Map<string, { at: number; value: LyricsDTO | null }>();
const inflight = new Map<string, Promise<LyricsDTO | null>>();

async function call<T>(path: string, params: Record<string, string>): Promise<T | null> {
  const res = await fetch(`${BASE}${path}?${new URLSearchParams(params)}`, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(7000),
    redirect: "error",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`LRCLIB responded ${res.status}`);
  return (await res.json()) as T;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

function toDTO(r: LrclibRecord): LyricsDTO | null {
  if (r.instrumental) return { source: "lrclib", synced: null, plain: null, instrumental: true, durationSec: r.duration ?? null };
  if (r.syncedLyrics?.trim()) {
    const synced = parseLrc(r.syncedLyrics);
    if (synced.length) return { source: "lrclib", synced, plain: r.plainLyrics?.trim() || synced.map((l) => l.text).join("\n"), instrumental: false, durationSec: r.duration ?? null };
  }
  return r.plainLyrics?.trim() ? lyricsFromText(r.plainLyrics, "lrclib", r.duration ?? null) : null;
}

/** Best search result: same song (title match), then closest duration, then timed lyrics. */
function pick(records: LrclibRecord[], q: { title: string; artist: string; durationSec: number | null }): LrclibRecord | null {
  const title = norm(q.title);
  const artist = norm(primaryArtist(q.artist));
  let best: LrclibRecord | null = null;
  let bestScore = -Infinity;
  for (const r of records) {
    if (!r.instrumental && !r.plainLyrics && !r.syncedLyrics) continue;
    const t = norm(lyricsQueryTitle(r.trackName));
    if (!(t === title || t.startsWith(title) || title.startsWith(t))) continue;
    let score = t === title ? 3 : 1;
    if (artist && norm(r.artistName).includes(artist)) score += 2;
    if (r.syncedLyrics) score += 1.5;
    if (q.durationSec && r.duration) score -= Math.min(4, Math.abs(r.duration - q.durationSec) / 3);
    if (score > bestScore) { best = r; bestScore = score; }
  }
  return best;
}

async function lookup(q: LyricsQuery): Promise<LyricsDTO | null> {
  const title = lyricsQueryTitle(q.title);
  const durationSec = q.durationSec && q.durationSec > 0 ? Math.round(q.durationSec) : null;
  // 1. Exact signature (LRCLIB matches the duration within ±2 s).
  const exact = await call<LrclibRecord>("/get", {
    track_name: title, artist_name: q.artist,
    ...(q.album ? { album_name: q.album } : {}),
    ...(durationSec ? { duration: String(durationSec) } : {}),
  });
  const exactDto = exact ? toDTO(exact) : null;
  if (exactDto) return exactDto;
  // 2. Search with the first credited artist, pick the best version.
  const results = await call<LrclibRecord[]>("/search", { track_name: title, artist_name: primaryArtist(q.artist) });
  const best = results?.length ? pick(results, { title, artist: q.artist, durationSec }) : null;
  return best ? toDTO(best) : null;
}

export const lyricsLookupEnabled = () => env.lyricsProvider !== "none";

export async function findLyrics(q: LyricsQuery): Promise<LyricsDTO | null> {
  if (!lyricsLookupEnabled() || !q.title.trim() || !q.artist.trim()) return null;
  const key = `${norm(q.title)}|${norm(q.artist)}|${q.durationSec ? Math.round(q.durationSec / 5) : ""}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < (hit.value ? FOUND_TTL : MISSING_TTL)) return hit.value;
  let p = inflight.get(key);
  if (!p) {
    p = lookup(q)
      .then((value) => {
        if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
        cache.set(key, { at: Date.now(), value });
        return value;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}
