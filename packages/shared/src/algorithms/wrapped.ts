// SPDX-License-Identifier: AGPL-3.0-only
// Listening statistics and OpenFy Wrapped summaries.

export interface PlayRow {
  trackId: string;
  artistId: string;
  genre: string | null;
  moods: string[];
  playedAt: Date | string;
  msPlayed: number;
}

export interface ListeningStats {
  totalMs: number;
  plays: number;
  uniqueTracks: number;
  uniqueArtists: number;
  topTracks: { id: string; plays: number; ms: number }[];
  topArtists: { id: string; plays: number; ms: number }[];
  topGenres: { slug: string; ms: number; share: number }[];
  topMoods: { slug: string; ms: number; share: number }[];
  daily: { date: string; ms: number; plays: number }[];
  hours: number[]; // ms listened per hour of day
  weekdays: number[]; // ms listened per weekday (0=Sun)
  peakHour: number | null;
  longestStreakDays: number;
  busiestDay: { date: string; ms: number } | null;
}

const dayKey = (d: Date, tzMin: number) => new Date(d.getTime() - tzMin * 60_000).toISOString().slice(0, 10);

function top<K>(m: Map<K, { plays: number; ms: number }>, n: number) {
  return [...m.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.ms - a.ms || b.plays - a.plays).slice(0, n);
}

export function computeStats(rows: PlayRow[], opts: { from: Date; to: Date; timezoneOffsetMinutes?: number; topN?: number }): ListeningStats {
  const tz = opts.timezoneOffsetMinutes ?? 0;
  const n = opts.topN ?? 10;
  const tracks = new Map<string, { plays: number; ms: number }>();
  const artists = new Map<string, { plays: number; ms: number }>();
  const genres = new Map<string, number>();
  const moods = new Map<string, number>();
  const days = new Map<string, { ms: number; plays: number }>();
  const hours = new Array<number>(24).fill(0);
  const weekdays = new Array<number>(7).fill(0);
  let totalMs = 0;

  for (const r of rows) {
    const at = new Date(r.playedAt);
    if (at < opts.from || at > opts.to) continue;
    totalMs += r.msPlayed;
    const t = tracks.get(r.trackId) ?? { plays: 0, ms: 0 };
    t.plays++; t.ms += r.msPlayed; tracks.set(r.trackId, t);
    const a = artists.get(r.artistId) ?? { plays: 0, ms: 0 };
    a.plays++; a.ms += r.msPlayed; artists.set(r.artistId, a);
    if (r.genre) genres.set(r.genre, (genres.get(r.genre) ?? 0) + r.msPlayed);
    for (const m of r.moods) moods.set(m, (moods.get(m) ?? 0) + r.msPlayed / Math.max(1, r.moods.length));
    const local = new Date(at.getTime() - tz * 60_000);
    hours[local.getUTCHours()] = (hours[local.getUTCHours()] ?? 0) + r.msPlayed;
    weekdays[local.getUTCDay()] = (weekdays[local.getUTCDay()] ?? 0) + r.msPlayed;
    const k = dayKey(at, tz);
    const d = days.get(k) ?? { ms: 0, plays: 0 };
    d.ms += r.msPlayed; d.plays++; days.set(k, d);
  }

  // Continuous daily series (bounded to 400 days so "all time" stays small).
  const daily: ListeningStats["daily"] = [];
  const start = new Date(Math.max(opts.from.getTime(), opts.to.getTime() - 400 * 86_400_000));
  for (let t = new Date(dayKey(start, tz) + "T00:00:00Z").getTime(); t <= opts.to.getTime(); t += 86_400_000) {
    const k = new Date(t).toISOString().slice(0, 10);
    daily.push({ date: k, ...(days.get(k) ?? { ms: 0, plays: 0 }) });
  }

  let longest = 0, run = 0;
  for (const d of daily) {
    run = d.plays > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  const busiest = [...days.entries()].sort((a, b) => b[1].ms - a[1].ms)[0];
  const share = (m: Map<string, number>) => {
    const total = [...m.values()].reduce((s, v) => s + v, 0) || 1;
    return [...m.entries()].map(([slug, ms]) => ({ slug, ms, share: ms / total })).sort((a, b) => b.ms - a.ms).slice(0, n);
  };

  return {
    totalMs,
    plays: [...tracks.values()].reduce((s, t) => s + t.plays, 0),
    uniqueTracks: tracks.size,
    uniqueArtists: artists.size,
    topTracks: top(tracks, n),
    topArtists: top(artists, n),
    topGenres: share(genres),
    topMoods: share(moods),
    daily,
    hours,
    weekdays,
    peakHour: totalMs > 0 ? hours.indexOf(Math.max(...hours)) : null,
    longestStreakDays: longest,
    busiestDay: busiest ? { date: busiest[0], ms: busiest[1].ms } : null,
  };
}

export type WrappedPeriod = "week" | "month" | "year";

export function periodRange(period: WrappedPeriod, now = new Date()): { from: Date; to: Date; label: string } {
  const to = now;
  if (period === "week") return { from: new Date(now.getTime() - 7 * 86_400_000), to, label: "Your week" };
  if (period === "month") return { from: new Date(now.getTime() - 30 * 86_400_000), to, label: "Your month" };
  return { from: new Date(Date.UTC(now.getUTCFullYear(), 0, 1)), to, label: `Your ${now.getUTCFullYear()}` };
}

/** Listening personality for the Wrapped story. */
export function wrappedPersona(s: ListeningStats): { name: string; blurb: string } {
  if (s.plays === 0) return { name: "The Newcomer", blurb: "Your story starts with the next song." };
  const ratio = s.uniqueTracks / s.plays;
  if (s.peakHour != null && (s.peakHour >= 22 || s.peakHour < 4)) return { name: "The Night Shift", blurb: "Your best listening happens after dark." };
  if (ratio > 0.7) return { name: "The Explorer", blurb: "You rarely play the same song twice." };
  if (ratio < 0.3) return { name: "The Devotee", blurb: "When you love a track, you really love it." };
  if (s.longestStreakDays >= 7) return { name: "The Ritualist", blurb: `Music every day — a ${s.longestStreakDays}-day streak.` };
  return { name: "The Curator", blurb: "Balanced, intentional, always on point." };
}
