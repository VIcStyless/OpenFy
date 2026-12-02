// SPDX-License-Identifier: AGPL-3.0-only
// Audio features for world-catalog songs (YouTube Music, Audius). Providers don't expose
// energy/valence/danceability, so songs get typical values for their genre ("priors"). That's
// enough for DNA, Vibe ranking and mixes to reflect what someone actually listens to.

import { GENRES } from "../constants";
import { youtubeGenreFromSlug, type YoutubeGenre } from "../world";
import type { TrackFeatures } from "./features";

/** [energy, valence, danceability, acousticness, typical BPM] per normalized genre. */
const PRIORS: Record<string, [number, number, number, number, number]> = {
  electronic: [0.75, 0.55, 0.72, 0.1, 125], techno: [0.82, 0.4, 0.78, 0.05, 130], house: [0.74, 0.65, 0.85, 0.08, 124],
  "tech-house": [0.78, 0.55, 0.86, 0.05, 126], "deep-house": [0.6, 0.55, 0.8, 0.12, 122], "progressive-house": [0.72, 0.6, 0.74, 0.08, 126],
  "future-house": [0.78, 0.62, 0.82, 0.06, 126], "tropical-house": [0.62, 0.72, 0.76, 0.2, 110], trance: [0.82, 0.55, 0.66, 0.05, 138],
  "drum-and-bass": [0.9, 0.5, 0.62, 0.05, 174], dubstep: [0.9, 0.4, 0.6, 0.04, 140], trap: [0.75, 0.45, 0.74, 0.08, 140],
  "hip-hop-rap": [0.68, 0.52, 0.78, 0.12, 95], "r-and-b-soul": [0.52, 0.6, 0.72, 0.3, 92], pop: [0.68, 0.68, 0.7, 0.2, 115],
  latin: [0.74, 0.72, 0.8, 0.2, 98], reggae: [0.55, 0.7, 0.75, 0.3, 85], dancehall: [0.72, 0.65, 0.82, 0.15, 100],
  rock: [0.8, 0.5, 0.5, 0.15, 120], metal: [0.92, 0.35, 0.4, 0.05, 130], punk: [0.9, 0.5, 0.45, 0.08, 160],
  alternative: [0.66, 0.48, 0.55, 0.25, 115], folk: [0.35, 0.52, 0.45, 0.8, 100], acoustic: [0.3, 0.55, 0.45, 0.9, 95],
  country: [0.55, 0.62, 0.58, 0.55, 110], jazz: [0.38, 0.58, 0.55, 0.7, 110], blues: [0.45, 0.45, 0.55, 0.6, 95],
  classical: [0.22, 0.45, 0.25, 0.95, 90], ambient: [0.18, 0.4, 0.25, 0.6, 80], lofi: [0.32, 0.55, 0.62, 0.45, 82],
  chillhop: [0.38, 0.6, 0.66, 0.4, 88], downtempo: [0.38, 0.48, 0.58, 0.35, 95], synthwave: [0.66, 0.55, 0.66, 0.08, 105],
  soundtrack: [0.45, 0.42, 0.35, 0.5, 100], world: [0.55, 0.62, 0.6, 0.5, 105], funk: [0.7, 0.72, 0.82, 0.3, 108],
  disco: [0.78, 0.8, 0.86, 0.15, 120], experimental: [0.55, 0.4, 0.42, 0.35, 110], devotional: [0.38, 0.62, 0.45, 0.6, 95],
  hyperpop: [0.88, 0.62, 0.68, 0.05, 150], jungle: [0.88, 0.52, 0.6, 0.05, 170], hardstyle: [0.95, 0.45, 0.58, 0.03, 150],
  "glitch-hop": [0.78, 0.55, 0.72, 0.06, 110], "future-bass": [0.76, 0.62, 0.62, 0.06, 150], electro: [0.8, 0.55, 0.76, 0.05, 128],
  moombahton: [0.75, 0.68, 0.82, 0.1, 110], "jersey-club": [0.85, 0.62, 0.86, 0.05, 140], vaporwave: [0.35, 0.5, 0.5, 0.3, 90],
  kids: [0.55, 0.8, 0.65, 0.5, 110],
};

const ALIASES: Record<string, string> = { "lo-fi": "lofi", "r-b": "r-and-b-soul", "r-and-b": "r-and-b-soul", "hip-hop": "hip-hop-rap", rap: "hip-hop-rap", "dnb": "drum-and-bass" };

/** "Hip-Hop/Rap" → "hip-hop-rap", "Drum & Bass" → "drum-and-bass", "Lo-Fi" → "lofi". */
export function normalizeGenre(genre: string): string {
  const slug = genre.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return ALIASES[slug] ?? slug;
}

/**
 * Key used to aggregate genres across the OpenFy catalog and the world catalog: the catalog's
 * slug when the genre exists there (so "House" and "house" are one genre), otherwise the
 * provider's display name.
 */
export function genreKey(genre: string | null | undefined): string | null {
  const name = genre?.trim();
  if (!name) return null;
  const norm = normalizeGenre(name);
  const catalog = GENRES.find((g) => g.slug === norm || normalizeGenre(g.name) === norm);
  return catalog ? catalog.slug : name;
}

/** Typical audio features for a genre, or null when unknown. */
export function genrePrior(genre: string | null | undefined) {
  if (!genre) return null;
  const p = PRIORS[normalizeGenre(genre)];
  return p ? { energy: p[0], valence: p[1], danceability: p[2], acousticness: p[3], bpm: p[4] } : null;
}

/** Features for a world-catalog song, estimated from its genre. */
export function worldTrackFeatures(t: { key: string; artistKey: string; genre: string | null; durationMs: number; bpm?: number | null; plays?: number | null }): TrackFeatures {
  const prior = genrePrior(t.genre);
  return {
    id: t.key,
    artistId: t.artistKey,
    genre: genreKey(t.genre),
    moods: [],
    bpm: t.bpm ?? null,
    camelotKey: null,
    energy: prior?.energy ?? null,
    valence: prior?.valence ?? null,
    danceability: prior?.danceability ?? null,
    acousticness: prior?.acousticness ?? null,
    playCount: t.plays ?? 0,
    durationMs: t.durationMs,
    releaseDate: new Date(0),
  };
}

// ── For you: personal picks from the world catalog ──────────────────

export type ForYouSource = "followed" | "familiar" | "related" | "genre" | "chart";

export interface ForYouCandidate {
  key: string;
  artistKey: string;
  source: ForYouSource;
  /** Human explanation, e.g. "Because you like Bad Bunny". */
  reason: string;
  popularity?: number | null;
}

export interface ForYouPick { key: string; artistKey: string; reason: string; source: ForYouSource; isNewArtist: boolean }

const SOURCE_WEIGHT: Record<ForYouSource, number> = { followed: 1, familiar: 0.82, related: 0.78, genre: 0.58, chart: 0.52 };

function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
}

/**
 * Ranks candidate songs into a personal mix. Rules: nothing played in the last days, nothing
 * already played often; at most `maxPerArtist` songs per artist and never the same artist twice
 * in a row; about `newArtistShare` of the picks from artists the listener hasn't played yet.
 * `seed` makes the order stable for a day instead of changing on every load.
 */
export function buildForYou(input: {
  candidates: ForYouCandidate[];
  playCounts: Map<string, number>;
  recent: Set<string>;
  knownArtists: Set<string>;
  seed: number;
  limit: number;
  maxPerArtist?: number;
  newArtistShare?: number;
  onlyNewArtists?: boolean;
}): ForYouPick[] {
  const maxPer = input.maxPerArtist ?? 2;
  const share = input.onlyNewArtists ? 1 : input.newArtistShare ?? 0.4;
  const rand = rng(input.seed);
  const best = new Map<string, ForYouCandidate & { score: number }>();
  for (const c of input.candidates) {
    if (input.recent.has(c.key) || (input.playCounts.get(c.key) ?? 0) >= 3) continue;
    const isNew = !input.knownArtists.has(c.artistKey);
    if (input.onlyNewArtists && !isNew) continue;
    const score = SOURCE_WEIGHT[c.source] + Math.min(0.15, Math.log10(1 + (c.popularity ?? 0)) / 60) + rand() * 0.35;
    const prev = best.get(c.key);
    if (!prev || score > prev.score) best.set(c.key, { ...c, score });
  }
  const ranked = [...best.values()].sort((a, b) => b.score - a.score);
  const fresh = ranked.filter((c) => !input.knownArtists.has(c.artistKey));
  const known = ranked.filter((c) => input.knownArtists.has(c.artistKey));
  const perArtist = new Map<string, number>();
  const out: ForYouPick[] = [];
  let lastArtist = "";
  const take = (queue: typeof ranked): boolean => {
    const i = queue.findIndex((c) => c.artistKey !== lastArtist && (perArtist.get(c.artistKey) ?? 0) < maxPer);
    if (i < 0) return false;
    const [c] = queue.splice(i, 1);
    perArtist.set(c!.artistKey, (perArtist.get(c!.artistKey) ?? 0) + 1);
    lastArtist = c!.artistKey;
    out.push({ key: c!.key, artistKey: c!.artistKey, reason: c!.reason, source: c!.source, isNewArtist: !input.knownArtists.has(c!.artistKey) });
    return true;
  };
  while (out.length < input.limit && (fresh.length || known.length)) {
    const newSoFar = out.filter((p) => p.isNewArtist).length;
    const wantNew = newSoFar < Math.ceil((out.length + 1) * share);
    if (!(wantNew ? take(fresh) || take(known) : take(known) || take(fresh))) {
      // Only blocked by the "not twice in a row" rule: relax it once.
      lastArtist = "";
      if (!(take(fresh) || take(known))) break;
    }
  }
  return separateArtists(out);
}

/** Swaps picks so the same artist doesn't play twice in a row, when another order allows it. */
function separateArtists(list: ForYouPick[]): ForYouPick[] {
  const a = [...list];
  const fits = (pos: number, artist: string, skip: number) =>
    (pos - 1 < 0 || pos - 1 === skip || a[pos - 1]!.artistKey !== artist) && (pos + 1 >= a.length || pos + 1 === skip || a[pos + 1]!.artistKey !== artist);
  for (let i = 1; i < a.length; i++) {
    if (a[i]!.artistKey !== a[i - 1]!.artistKey) continue;
    for (let j = 0; j < a.length; j++) {
      if (Math.abs(j - i) < 1 || a[j]!.artistKey === a[i]!.artistKey) continue;
      if (fits(i, a[j]!.artistKey, j) && fits(j, a[i]!.artistKey, i)) {
        [a[i], a[j]] = [a[j]!, a[i]!];
        break;
      }
    }
  }
  return a;
}

/** Provider genres that usually fit each OpenFy mood (for mood-only Vibe searches in the world catalog). */
export const MOOD_GENRES: Record<string, string[]> = {
  focus: ["Lo-Fi", "Ambient"], chill: ["Lo-Fi", "Downtempo"], energetic: ["Electronic", "Pop"], dreamy: ["Ambient", "Downtempo"],
  melancholic: ["Alternative", "R&B/Soul"], uplifting: ["Pop", "House"], night: ["Electronic", "R&B/Soul"], workout: ["Hip-Hop/Rap", "Electronic"],
};

// Song genres (YouTube topics, Audius genres) → the closest YouTube Music genre page.
const TO_YOUTUBE: Record<string, string> = {
  pop: "pop", hyperpop: "pop", disco: "pop", latin: "latin", reggaeton: "reggaeton", moombahton: "reggaeton", dancehall: "reggae",
  "hip-hop-rap": "hip-hop-rap", trap: "hip-hop-rap", "r-and-b-soul": "r-and-b-soul", soul: "r-and-b-soul", funk: "r-and-b-soul",
  rock: "rock", punk: "rock", alternative: "alternative", folk: "alternative", acoustic: "alternative", experimental: "alternative",
  electronic: "electronic", house: "electronic", "deep-house": "electronic", techno: "electronic", trance: "electronic", dubstep: "electronic",
  "drum-and-bass": "electronic", "future-bass": "electronic", electro: "electronic", synthwave: "electronic",
  world: "k-pop-and-asia", reggae: "reggae", country: "country", jazz: "jazz", blues: "jazz", classical: "classical", soundtrack: "classical",
  devotional: "christian", metal: "metal", lofi: "lo-fi", chillhop: "lo-fi", ambient: "lo-fi", downtempo: "lo-fi",
};

/** The YouTube Music genre page closest to a song genre, or null when none fits. */
export function youtubeGenreFor(genre: string | null | undefined): YoutubeGenre | null {
  if (!genre?.trim()) return null;
  const slug = TO_YOUTUBE[normalizeGenre(genre)];
  return slug ? youtubeGenreFromSlug(slug) : null;
}
