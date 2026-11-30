// SPDX-License-Identifier: AGPL-3.0-only
// "Describe a vibe" → smart playlist rules. Fully local keyword understanding (English + Spanish);
// no third-party AI service is contacted.

import type { TrackFeatures } from "./features";

interface Hint { moods?: string[]; genres?: string[]; energy?: [number, number]; bpm?: [number, number]; valence?: [number, number] }

const LEXICON: [RegExp, Hint, string][] = [
  [/\b(study|studying|focus|concentrat\w*|work(ing)?|code|coding|estudi\w*|concentra\w*|trabaj\w*)\b/i, { moods: ["focus"], energy: [0.15, 0.6] }, "focus"],
  [/\b(chill|relax\w*|calm|lazy|sunday|relaj\w*|tranquil\w*|calma)\b/i, { moods: ["chill"], energy: [0, 0.55] }, "chill"],
  [/\b(party|dance|club|fiesta|bail\w*|discoteca)\b/i, { genres: ["house", "techno"], energy: [0.6, 1], bpm: [115, 135] }, "dance"],
  [/\b(run|running|gym|workout|train\w*|correr|entren\w*|ejercicio)\b/i, { moods: ["workout", "energetic"], energy: [0.65, 1], bpm: [120, 180] }, "workout"],
  [/\b(sad|melanchol\w*|rain\w*|lonely|triste|lluvi\w*|nostalg\w*)\b/i, { moods: ["melancholic"], valence: [0, 0.45] }, "melancholic"],
  [/\b(happy|sunny|bright|upbeat|feliz|alegr\w*|sol)\b/i, { moods: ["uplifting"], valence: [0.55, 1] }, "uplifting"],
  [/\b(night|midnight|late|drive|driving|noche|madrugada|conduc\w*)\b/i, { moods: ["night"], genres: ["synthwave"] }, "night"],
  [/\b(dream\w*|float\w*|space|sleep\w*|sueñ\w*|dormir|espacio)\b/i, { moods: ["dreamy"], genres: ["ambient"], energy: [0, 0.45] }, "dreamy"],
  [/\b(energy|energetic|hype|intense|energ\w*|intens\w*)\b/i, { moods: ["energetic"], energy: [0.65, 1] }, "energetic"],
  [/\b(retro|80s|neon|synth\w*)\b/i, { genres: ["synthwave"] }, "synthwave"],
  [/\b(lo-?fi|beats|hip.?hop|boom.?bap)\b/i, { genres: ["lofi", "chillhop"] }, "lofi"],
  [/\b(ambient|drone|atmospher\w*|atmosf\w*)\b/i, { genres: ["ambient"] }, "ambient"],
  [/\b(dnb|drum.?(and|&|n).?bass|jungle)\b/i, { genres: ["drum-and-bass"], bpm: [160, 180] }, "drum & bass"],
  [/\b(techno|warehouse|rave)\b/i, { genres: ["techno"] }, "techno"],
  [/\b(house|deep house)\b/i, { genres: ["house"] }, "house"],
  [/\b(downtempo|trip.?hop)\b/i, { genres: ["downtempo"] }, "downtempo"],
];

export interface Vibe {
  moods: string[];
  genres: string[];
  energy: [number, number] | null;
  bpm: [number, number] | null;
  valence: [number, number] | null;
  matched: string[];
  title: string;
}

export function parseVibe(text: string): Vibe {
  const matched: string[] = [];
  const moods = new Set<string>(), genres = new Set<string>();
  let energy: [number, number] | null = null, bpm: [number, number] | null = null, valence: [number, number] | null = null;
  const merge = (a: [number, number] | null, b: [number, number]): [number, number] => {
    if (!a) return b;
    const m: [number, number] = [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
    return m[0] <= m[1] ? m : a; // contradictory hints: keep the first
  };
  for (const [re, hint, label] of LEXICON) {
    if (!re.test(text)) continue;
    matched.push(label);
    hint.moods?.forEach((m) => moods.add(m));
    hint.genres?.forEach((g) => genres.add(g));
    if (hint.energy) energy = merge(energy, hint.energy);
    if (hint.bpm) bpm = merge(bpm, hint.bpm);
    if (hint.valence) valence = merge(valence, hint.valence);
  }
  const explicitBpm = /(\d{2,3})\s*bpm/i.exec(text);
  if (explicitBpm) {
    const b = Number(explicitBpm[1]);
    bpm = [b - 6, b + 6];
    matched.push(`${b} bpm`);
  }
  const title = matched.length ? matched.slice(0, 3).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" · ") : "Open Mix";
  return { moods: [...moods], genres: [...genres], energy, bpm, valence, matched, title };
}

const rangeFit = (v: number | null, r: [number, number] | null) => {
  if (!r) return 0;
  if (v == null) return -0.2;
  if (v >= r[0] && v <= r[1]) return 1;
  const d = v < r[0] ? r[0] - v : v - r[1];
  return Math.max(-1, 1 - d * 5);
};

/** Ranks tracks against a parsed vibe. Categorical hits count most; numeric ranges refine. */
export function rankByVibe(tracks: TrackFeatures[], vibe: Vibe, limit = 25): { trackId: string; score: number }[] {
  return tracks
    .map((t) => {
      let s = 0;
      if (t.genre && vibe.genres.includes(t.genre)) s += 2;
      s += t.moods.filter((m) => vibe.moods.includes(m)).length * 1.5;
      s += rangeFit(t.energy, vibe.energy) + rangeFit(t.valence, vibe.valence);
      s += vibe.bpm ? rangeFit(t.bpm == null ? null : t.bpm / 100, [vibe.bpm[0] / 100, vibe.bpm[1] / 100]) : 0;
      s += Math.log1p(t.playCount) * 0.01;
      return { trackId: t.id, score: s };
    })
    .filter((x) => x.score > 0 || vibe.matched.length === 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
