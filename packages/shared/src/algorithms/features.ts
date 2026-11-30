// SPDX-License-Identifier: AGPL-3.0-only
// Common feature model used by every recommendation algorithm.

export interface TrackFeatures {
  id: string;
  artistId: string;
  genre: string | null;
  moods: string[];
  bpm: number | null;
  camelotKey: string | null;
  energy: number | null;
  valence: number | null;
  danceability: number | null;
  acousticness: number | null;
  playCount: number;
  durationMs: number;
  releaseDate: Date | string;
}

export interface ListenSignal {
  trackId: string;
  playedAt: Date | string;
  msPlayed: number;
  completed: boolean;
  skipped: boolean;
}

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const val = (x: number | null | undefined, fallback = 0.5) => (x == null || Number.isNaN(x) ? fallback : x);

/** Normalises BPM into 0..1 over a 60–180 range (with half/double-time folding). */
export function normBpm(bpm: number | null | undefined): number {
  if (bpm == null) return 0.5;
  let b = bpm;
  while (b > 180) b /= 2;
  while (b < 60) b *= 2;
  return clamp01((b - 60) / 120);
}

/** Numeric audio-feature vector: energy, valence, danceability, acousticness, tempo. */
export function audioVector(t: Pick<TrackFeatures, "energy" | "valence" | "danceability" | "acousticness" | "bpm">): number[] {
  return [val(t.energy), val(t.valence), val(t.danceability), val(t.acousticness), normBpm(t.bpm)];
}

export function euclidean(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    s += d * d;
  }
  return Math.sqrt(s);
}

/** Similarity 0..1 from audio vectors (max distance is sqrt(5)). */
export function audioSimilarity(a: number[], b: number[]): number {
  return 1 - euclidean(a, b) / Math.sqrt(a.length);
}

/** Weight of a listen: recency decay × engagement. */
export function listenWeight(s: ListenSignal, durationMs: number, now: Date, halfLifeDays = 30): number {
  const ageDays = (now.getTime() - new Date(s.playedAt).getTime()) / 86_400_000;
  const decay = Math.pow(0.5, Math.max(0, ageDays) / halfLifeDays);
  const engagement = s.completed ? 1 : s.skipped ? 0.15 : clamp01(s.msPlayed / Math.max(1, durationMs)) * 0.9 + 0.1;
  return decay * engagement;
}

export function normalizeWeights<K extends string>(m: Map<K, number>): { key: K; weight: number }[] {
  let total = 0;
  for (const v of m.values()) total += v;
  if (total <= 0) return [];
  return [...m.entries()].map(([key, v]) => ({ key, weight: v / total })).sort((a, b) => b.weight - a.weight);
}

/** Shannon entropy normalised to 0..1. */
export function normalizedEntropy(weights: number[]): number {
  const n = weights.filter((w) => w > 0).length;
  if (n <= 1) return 0;
  let h = 0;
  for (const w of weights) if (w > 0) h -= w * Math.log(w);
  return h / Math.log(n);
}
