// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy Discover & Radio — content-based recommendations with diversity re-ranking.

import { GENRES } from "../constants";
import { seededRandom } from "../format";
import { type TrackFeatures, audioSimilarity, audioVector, clamp01 } from "./features";
import type { TasteProfile } from "./dna";

export interface Recommendation { trackId: string; score: number; reasons: string[] }

export interface RecommendContext {
  candidates: TrackFeatures[];
  /** trackId → last played timestamp (ms) */
  recentlyPlayed?: Map<string, number>;
  liked?: Set<string>;
  exclude?: Set<string>;
  now?: Date;
  limit?: number;
  /** Penalty applied for each additional track by the same artist (MMR-style). */
  artistPenalty?: number;
}

const genreNames = (slug: string) => GENRES.find((g) => g.slug === slug)?.name ?? slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

function popularity(candidates: TrackFeatures[]): (t: TrackFeatures) => number {
  const max = Math.max(1, ...candidates.map((c) => c.playCount));
  return (t) => Math.log1p(t.playCount) / Math.log1p(max);
}

function diversify(scored: (Recommendation & { artistId: string })[], limit: number, penalty: number): Recommendation[] {
  const out: Recommendation[] = [];
  const perArtist = new Map<string, number>();
  const pool = [...scored];
  while (out.length < limit && pool.length) {
    let bestIdx = 0, best = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const c = pool[i]!;
      const adj = c.score - (perArtist.get(c.artistId) ?? 0) * penalty;
      if (adj > best) { best = adj; bestIdx = i; }
    }
    const [pick] = pool.splice(bestIdx, 1);
    if (!pick) break;
    perArtist.set(pick.artistId, (perArtist.get(pick.artistId) ?? 0) + 1);
    out.push({ trackId: pick.trackId, score: Math.round(best * 1000) / 1000, reasons: pick.reasons });
  }
  return out;
}

/** Personalised recommendations for a taste profile. Falls back to popularity when the profile is empty. */
export function recommendForProfile(profile: TasteProfile, ctx: RecommendContext): Recommendation[] {
  const now = (ctx.now ?? new Date()).getTime();
  const pop = popularity(ctx.candidates);
  const genreW = new Map(profile.genres.map((g) => [g.key, g.weight]));
  const moodW = new Map(profile.moods.map((g) => [g.key, g.weight]));
  const artistW = new Map(profile.artists.map((g) => [g.key, g.weight]));
  const topGenre = profile.genres[0]?.weight ?? 1;
  const topMood = profile.moods[0]?.weight ?? 1;
  const target = [profile.energy, profile.valence, profile.danceability, profile.acousticness, profile.tempo];
  const cold = profile.totalListens === 0 && profile.genres.length === 0;

  const scored = ctx.candidates
    .filter((t) => !ctx.exclude?.has(t.id))
    .map((t) => {
      const reasons: string[] = [];
      const g = t.genre ? (genreW.get(t.genre) ?? 0) / topGenre : 0;
      const m = t.moods.length ? Math.max(0, ...t.moods.map((x) => (moodW.get(x) ?? 0) / topMood)) : 0;
      const a = audioSimilarity(audioVector(t), target);
      const art = Math.min(1, (artistW.get(t.artistId) ?? 0) * 4);
      const p = pop(t);
      let score = cold ? 0.2 * a + 0.8 * p : 0.34 * g + 0.18 * m + 0.28 * a + 0.1 * art + 0.1 * p;
      const last = ctx.recentlyPlayed?.get(t.id);
      if (last == null) score += 0.08;
      else {
        const days = (now - last) / 86_400_000;
        score -= clamp01(1 - days / 7) * 0.35;
      }
      if (ctx.liked?.has(t.id)) score -= 0.05; // you already know it
      if (cold) reasons.push("Popular on OpenFy");
      else {
        if (g > 0.6 && t.genre) reasons.push(`Because you listen to ${genreNames(t.genre)}`);
        if (a > 0.85) reasons.push("Matches your sound");
        if (art > 0.3) reasons.push("From an artist you love");
        if (last == null) reasons.push("New to you");
      }
      return { trackId: t.id, artistId: t.artistId, score, reasons: reasons.slice(0, 2) };
    })
    .sort((x, y) => y.score - x.score);

  return diversify(scored, ctx.limit ?? 30, ctx.artistPenalty ?? 0.12);
}

export type RadioSeed =
  | { type: "track"; tracks: TrackFeatures[] }
  | { type: "genre"; slug: string }
  | { type: "mood"; slug: string }
  | { type: "artist"; artistId: string; tracks: TrackFeatures[] }
  | { type: "profile"; profile: TasteProfile };

/**
 * OpenFy Radio — endless station. Ranks candidates by similarity to the seed and samples with a
 * temperature so stations don't feel deterministic. `round` changes the sample for continuation.
 */
export function radioStation(seed: RadioSeed, ctx: RecommendContext & { round?: number }): Recommendation[] {
  const rnd = seededRandom(1 + (ctx.round ?? 0) * 7919 + ctx.candidates.length);
  let scoreFn: (t: TrackFeatures) => number;
  if (seed.type === "profile") {
    const recs = recommendForProfile(seed.profile, { ...ctx, limit: ctx.candidates.length });
    const map = new Map(recs.map((r) => [r.trackId, r.score]));
    scoreFn = (t) => map.get(t.id) ?? 0;
  } else if (seed.type === "genre") {
    scoreFn = (t) => (t.genre === seed.slug ? 1 : 0.15) + 0.2 * (t.playCount > 0 ? 1 : 0);
  } else if (seed.type === "mood") {
    scoreFn = (t) => (t.moods.includes(seed.slug) ? 1 : 0.1);
  } else {
    const seedTracks = seed.tracks.length ? seed.tracks : [];
    const vecs = seedTracks.map(audioVector);
    const centroid = vecs.length ? vecs[0]!.map((_, i) => vecs.reduce((s, v) => s + (v[i] ?? 0), 0) / vecs.length) : [0.5, 0.5, 0.5, 0.5, 0.5];
    const genres = new Set(seedTracks.map((t) => t.genre).filter(Boolean));
    const moods = new Set(seedTracks.flatMap((t) => t.moods));
    const artistId = seed.type === "artist" ? seed.artistId : null;
    scoreFn = (t) =>
      0.5 * audioSimilarity(audioVector(t), centroid) +
      0.25 * (t.genre && genres.has(t.genre) ? 1 : 0) +
      0.15 * (t.moods.some((m) => moods.has(m)) ? 1 : 0) +
      0.1 * (artistId && t.artistId === artistId ? 1 : 0);
  }

  const scored = ctx.candidates
    .filter((t) => !ctx.exclude?.has(t.id))
    .map((t) => ({ trackId: t.id, artistId: t.artistId, score: scoreFn(t) + rnd() * 0.18, reasons: ["Radio pick"] }))
    .sort((a, b) => b.score - a.score);
  return diversify(scored, ctx.limit ?? 20, ctx.artistPenalty ?? 0.2);
}
