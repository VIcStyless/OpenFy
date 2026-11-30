// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy Smart Playlists — rule evaluation shared by the server and local library.

import { seededRandom } from "../format";
import type { SmartPlaylistRules, SmartRule } from "../types";
import type { TrackFeatures } from "./features";

export interface SmartTrack extends TrackFeatures {
  artistName: string;
}

export interface SmartContext {
  liked: Set<string>;
  seed?: number;
}

function fieldValue(t: SmartTrack, r: SmartRule, ctx: SmartContext): unknown {
  switch (r.field) {
    case "genre": return t.genre;
    case "mood": return t.moods;
    case "bpm": return t.bpm;
    case "energy": return t.energy;
    case "valence": return t.valence;
    case "danceability": return t.danceability;
    case "durationMs": return t.durationMs;
    case "releaseYear": return new Date(t.releaseDate).getUTCFullYear();
    case "artist": return t.artistName;
    case "liked": return ctx.liked.has(t.id);
    case "playCount": return t.playCount;
    case "camelotKey": return t.camelotKey;
  }
}

export function matchesRule(t: SmartTrack, r: SmartRule, ctx: SmartContext): boolean {
  const v = fieldValue(t, r, ctx);
  const target = r.value;
  if (Array.isArray(v)) {
    // multi-valued (moods)
    const has = v.map(String).map((x) => x.toLowerCase()).includes(String(target).toLowerCase());
    return r.op === "isNot" ? !has : has;
  }
  if (v == null) return r.op === "isNot";
  switch (r.op) {
    case "is": return typeof v === "string" ? v.toLowerCase() === String(target).toLowerCase() : v === target;
    case "isNot": return typeof v === "string" ? v.toLowerCase() !== String(target).toLowerCase() : v !== target;
    case "gte": return typeof v === "number" && v >= Number(target);
    case "lte": return typeof v === "number" && v <= Number(target);
    case "between": {
      if (!Array.isArray(target) || typeof v !== "number") return false;
      const [lo, hi] = target;
      return v >= Math.min(lo, hi) && v <= Math.max(lo, hi);
    }
    case "contains": return String(v).toLowerCase().includes(String(target).toLowerCase());
  }
}

export function evaluateSmartPlaylist(tracks: SmartTrack[], spec: SmartPlaylistRules, ctx: SmartContext): string[] {
  const hits = tracks.filter((t) =>
    spec.match === "all" ? spec.rules.every((r) => matchesRule(t, r, ctx)) : spec.rules.some((r) => matchesRule(t, r, ctx)),
  );
  const sorted = [...hits];
  switch (spec.sort) {
    case "popular": sorted.sort((a, b) => b.playCount - a.playCount || a.id.localeCompare(b.id)); break;
    case "newest": sorted.sort((a, b) => new Date(b.releaseDate).getTime() - new Date(a.releaseDate).getTime()); break;
    case "bpm": sorted.sort((a, b) => (a.bpm ?? 0) - (b.bpm ?? 0)); break;
    case "energy": sorted.sort((a, b) => (b.energy ?? 0) - (a.energy ?? 0)); break;
    case "random": {
      const rnd = seededRandom(ctx.seed ?? 42);
      for (let i = sorted.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [sorted[i], sorted[j]] = [sorted[j]!, sorted[i]!];
      }
    }
  }
  return sorted.slice(0, spec.limit).map((t) => t.id);
}

export function describeRule(r: SmartRule): string {
  const label: Record<string, string> = { durationMs: "duration (ms)", releaseYear: "release year", camelotKey: "key", playCount: "plays" };
  const f = label[r.field] ?? r.field;
  const ops: Record<string, string> = { is: "is", isNot: "is not", gte: "≥", lte: "≤", between: "between", contains: "contains" };
  const v = Array.isArray(r.value) ? `${r.value[0]}–${r.value[1]}` : String(r.value);
  return `${f} ${ops[r.op]} ${v}`;
}
