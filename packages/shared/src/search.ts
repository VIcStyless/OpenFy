// SPDX-License-Identifier: AGPL-3.0-only
// Search across sources: one relevance score for results from different providers (each ranks its
// own results differently), filters and sorting shared by the search page.

/** Lower-case, accents removed, punctuation as spaces. */
export function normalizeSearch(s: string): string {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * How well a song matches a query, 0 (no match) … ~4. Exact title/artist matches first, then
 * prefixes, then words found anywhere; popularity only breaks ties (see `rankResults`).
 */
export function matchScore(query: string, fields: { title: string; artist?: string | null; extra?: (string | null | undefined)[] }): number {
  const q = normalizeSearch(query);
  if (!q) return 0;
  const title = normalizeSearch(fields.title);
  const artist = normalizeSearch(fields.artist ?? "");
  const extra = normalizeSearch((fields.extra ?? []).filter(Boolean).join(" "));
  let score = 0;
  if (title === q) score = 3;
  else if (artist === q) score = 2.6;
  else if (`${artist} ${title}` === q || `${title} ${artist}` === q) score = 3.2;
  else if (title.startsWith(q)) score = 2;
  else if (artist.startsWith(q)) score = 1.7;
  else if (title.includes(q)) score = 1.2;
  else if (artist.includes(q)) score = 1;
  const words = q.split(" ").filter((w) => w.length > 1);
  if (words.length) {
    const hay = ` ${title} ${artist} ${extra} `;
    const found = words.filter((w) => hay.includes(` ${w}`)).length;
    score += (found / words.length) * 0.8;
    if (!score && extra.includes(q)) score = 0.5;
  }
  return Math.round(score * 1000) / 1000;
}

export type ResultSort = "relevance" | "plays" | "title" | "shortest" | "longest";
export type DurationFilter = "any" | "short" | "medium" | "long";

export const DURATION_FILTERS: { id: DurationFilter; label: string }[] = [
  { id: "any", label: "Any length" },
  { id: "short", label: "Under 3 min" },
  { id: "medium", label: "3–6 min" },
  { id: "long", label: "Over 6 min (mixes, sets)" },
];

export function fitsDuration(ms: number, f: DurationFilter): boolean {
  if (f === "any") return true;
  if (!ms) return false;
  if (f === "short") return ms < 180_000;
  if (f === "medium") return ms >= 180_000 && ms <= 360_000;
  return ms > 360_000;
}

export interface Rankable { title: string; artist: string; durationMs: number; plays: number | null }

/** Sorts results from several sources into one list. Stable: equal items keep their order. */
export function rankResults<T>(items: T[], query: string, sort: ResultSort, view: (t: T) => Rankable): T[] {
  const decorated = items.map((item, i) => {
    const v = view(item);
    return { item, i, v, score: sort === "relevance" ? matchScore(query, { title: v.title, artist: v.artist }) : 0 };
  });
  const pop = (v: Rankable) => Math.log10((v.plays ?? 0) + 1);
  const cmp: Record<ResultSort, (a: (typeof decorated)[number], b: (typeof decorated)[number]) => number> = {
    relevance: (a, b) => b.score - a.score || pop(b.v) - pop(a.v),
    plays: (a, b) => (b.v.plays ?? -1) - (a.v.plays ?? -1),
    title: (a, b) => a.v.title.localeCompare(b.v.title, undefined, { sensitivity: "base" }),
    shortest: (a, b) => (a.v.durationMs || Infinity) - (b.v.durationMs || Infinity),
    longest: (a, b) => b.v.durationMs - a.v.durationMs,
  };
  return decorated.sort((a, b) => cmp[sort](a, b) || a.i - b.i).map((d) => d.item);
}

/** Completions for the search box from things the listener already has: no network involved. */
export function suggest(query: string, candidates: string[], limit = 6): string[] {
  const q = normalizeSearch(query);
  if (q.length < 1) return [];
  const seen = new Set<string>();
  const scored: { s: string; score: number }[] = [];
  for (const c of candidates) {
    const n = normalizeSearch(c);
    if (!n || n === q || seen.has(n)) continue;
    seen.add(n);
    const score = n.startsWith(q) ? 2 : n.split(" ").some((w) => w.startsWith(q)) ? 1.5 : n.includes(q) ? 1 : 0;
    if (score) scored.push({ s: c.trim(), score: score - Math.min(n.length, 60) / 600 });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.s);
}
