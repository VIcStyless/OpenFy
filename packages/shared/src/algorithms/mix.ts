// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy Mix — orders tracks for smooth transitions using harmonic (Camelot) compatibility,
// tempo proximity (with half/double time) and an energy curve.

import { type TrackFeatures, clamp01, val } from "./features";

export type EnergyCurve = "wave" | "rise" | "steady" | "cooldown";

function parseCamelot(k: string | null): { n: number; l: "A" | "B" } | null {
  if (!k) return null;
  const m = /^(\d{1,2})([AB])$/i.exec(k.trim());
  if (!m) return null;
  const n = Number(m[1]);
  if (n < 1 || n > 12) return null;
  return { n, l: m[2]!.toUpperCase() as "A" | "B" };
}

/** 1 = perfect harmonic match, 0.5 = unknown, lower = clash. */
export function keyCompatibility(a: string | null, b: string | null): number {
  const x = parseCamelot(a), y = parseCamelot(b);
  if (!x || !y) return 0.5;
  const dist = Math.min((x.n - y.n + 12) % 12, (y.n - x.n + 12) % 12);
  if (dist === 0 && x.l === y.l) return 1;
  if (dist === 0) return 0.85; // relative major/minor
  if (dist === 1 && x.l === y.l) return 0.9; // adjacent on the wheel
  if (dist === 2 && x.l === y.l) return 0.55; // energy boost
  if (dist === 1) return 0.45; // diagonal
  return Math.max(0.05, 0.35 - dist * 0.04);
}

/** 1 = same tempo, decays to 0 at ±12% difference. Half/double time is considered compatible. */
export function bpmCompatibility(a: number | null, b: number | null): number {
  if (!a || !b) return 0.5;
  const ratios = [b / a, (b * 2) / a, b / (a * 2)];
  const best = Math.min(...ratios.map((r) => Math.abs(1 - r)));
  return clamp01(1 - best / 0.12);
}

export function transitionScore(a: TrackFeatures, b: TrackFeatures) {
  const key = keyCompatibility(a.camelotKey, b.camelotKey);
  const bpm = bpmCompatibility(a.bpm, b.bpm);
  const energy = 1 - Math.min(1, Math.abs(val(a.energy) - val(b.energy)) * 2);
  return { key, bpm, energy, total: 0.42 * key + 0.38 * bpm + 0.2 * energy };
}

function targetEnergy(curve: EnergyCurve, pos: number, lo: number, hi: number): number {
  const t = pos; // 0..1
  const span = hi - lo;
  switch (curve) {
    case "rise": return lo + span * t;
    case "cooldown": return hi - span * t;
    case "steady": return (lo + hi) / 2;
    default: return lo + span * Math.sin(Math.PI * t) ** 1.2; // build → peak → land
  }
}

export interface MixResult {
  order: string[];
  transitions: { from: string; to: string; score: number; key: number; bpm: number; energy: number }[];
  averageScore: number;
}

/** Greedy construction followed by 2-opt refinement. Deterministic. */
export function orderMix(tracks: TrackFeatures[], curve: EnergyCurve = "wave"): MixResult {
  if (tracks.length < 2) return { order: tracks.map((t) => t.id), transitions: [], averageScore: 1 };
  const energies = tracks.map((t) => val(t.energy));
  const lo = Math.min(...energies), hi = Math.max(...energies);
  const n = tracks.length;

  const cost = (seq: TrackFeatures[]) => {
    let s = 0;
    for (let i = 0; i < seq.length; i++) {
      const fit = 1 - Math.abs(val(seq[i]!.energy) - targetEnergy(curve, i / (n - 1), lo, hi));
      s += 0.35 * fit;
      if (i > 0) s += transitionScore(seq[i - 1]!, seq[i]!).total;
    }
    return s;
  };

  // Greedy: start from the track that best fits the first target energy.
  const remaining = [...tracks];
  const t0 = targetEnergy(curve, 0, lo, hi);
  remaining.sort((a, b) => Math.abs(val(a.energy) - t0) - Math.abs(val(b.energy) - t0) || a.id.localeCompare(b.id));
  const seq: TrackFeatures[] = [remaining.shift()!];
  while (remaining.length) {
    const prev = seq[seq.length - 1]!;
    const target = targetEnergy(curve, seq.length / (n - 1), lo, hi);
    let bi = 0, bs = -Infinity;
    remaining.forEach((c, i) => {
      const s = transitionScore(prev, c).total + 0.35 * (1 - Math.abs(val(c.energy) - target));
      if (s > bs) { bs = s; bi = i; }
    });
    seq.push(remaining.splice(bi, 1)[0]!);
  }

  // 2-opt refinement (bounded).
  // Each pass is O(n³); keep large mixes responsive by limiting passes.
  const maxIter = n > 80 ? 0 : n > 40 ? 3 : 25;
  let best = cost(seq), improved = true, iter = 0;
  while (improved && iter++ < maxIter) {
    improved = false;
    for (let i = 1; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const cand = [...seq.slice(0, i), ...seq.slice(i, j + 1).reverse(), ...seq.slice(j + 1)];
        const c = cost(cand);
        if (c > best + 1e-9) { seq.splice(0, n, ...cand); best = c; improved = true; }
      }
    }
  }

  const transitions = seq.slice(1).map((t, i) => {
    const s = transitionScore(seq[i]!, t);
    return { from: seq[i]!.id, to: t.id, score: s.total, key: s.key, bpm: s.bpm, energy: s.energy };
  });
  const averageScore = transitions.reduce((s, t) => s + t.score, 0) / transitions.length;
  return { order: seq.map((t) => t.id), transitions, averageScore };
}
