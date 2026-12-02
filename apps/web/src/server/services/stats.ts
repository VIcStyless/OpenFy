// SPDX-License-Identifier: AGPL-3.0-only
import "server-only";
import { prisma } from "@openfy/database";
import { computeStats, periodRange, wrappedPersona, type WrappedPeriod } from "@openfy/shared";
import { artistImage, tracksByIds } from "../dto";
import { worldRowToDTO } from "./world";

// World-catalog plays are merged in with prefixed keys so they never collide with catalog ids.
const W = "world:";

const DAY = 86_400_000;

async function rowsFor(userId: string, from: Date, to: Date) {
  const plays = await prisma.playEvent.findMany({
    where: { userId, playedAt: { gte: from, lte: to } },
    select: { trackId: true, playedAt: true, msPlayed: true, track: { select: { artistId: true, genre: { select: { slug: true } }, moods: { select: { slug: true } } } } },
    take: 50_000,
  });
  const world = await prisma.worldPlay.findMany({
    where: { userId, playedAt: { gte: from, lte: to } },
    select: { worldTrackId: true, playedAt: true, msPlayed: true, worldTrack: { select: { provider: true, artistId: true, artist: true, genre: true } } },
    take: 50_000,
  });
  return [
    ...plays.map((p) => ({ trackId: p.trackId, artistId: p.track.artistId, genre: p.track.genre?.slug ?? null, moods: p.track.moods.map((m) => m.slug), playedAt: p.playedAt, msPlayed: p.msPlayed })),
    ...world.map((p) => ({
      trackId: W + p.worldTrackId,
      // Audius artists by id; YouTube channels by name.
      artistId: `${W}${p.worldTrack.provider}:${p.worldTrack.artistId ?? p.worldTrack.artist}`,
      genre: p.worldTrack.genre ? W + p.worldTrack.genre : null, moods: [], playedAt: p.playedAt, msPlayed: p.msPlayed,
    })),
  ];
}

async function hydrate(userId: string, stats: ReturnType<typeof computeStats>) {
  const worldTrackIds = stats.topTracks.filter((t) => t.id.startsWith(W)).map((t) => t.id.slice(W.length));
  const worldArtistKeys = stats.topArtists.filter((a) => a.id.startsWith(W)).map((a) => a.id.slice(W.length));
  const [tracks, artists, worldTracks, worldArtistRows] = await Promise.all([
    tracksByIds(stats.topTracks.filter((t) => !t.id.startsWith(W)).map((t) => t.id), userId),
    prisma.artist.findMany({ where: { id: { in: stats.topArtists.map((a) => a.id) } }, select: { id: true, name: true, slug: true, imageUrl: true, hue: true } }),
    worldTrackIds.length ? prisma.worldTrack.findMany({ where: { id: { in: worldTrackIds } } }) : [],
    // One representative track per world artist (for name and artwork).
    worldArtistKeys.length ? prisma.worldTrack.findMany({
      where: { OR: worldArtistKeys.map((k) => { const [provider, ...rest] = k.split(":"); const key = rest.join(":"); return provider === "audius" ? { provider, artistId: key } : { provider: provider!, artist: key }; }) },
      orderBy: { updatedAt: "desc" }, take: 200,
    }) : [],
  ]);
  const tById = new Map(tracks.map((t) => [t.id, t]));
  const wById = new Map(worldTracks.map((t) => [t.id, t]));
  const aById = new Map(artists.map((a) => [a.id, a]));
  const wArtist = new Map<string, (typeof worldArtistRows)[number]>();
  for (const r of worldArtistRows) {
    const key = `${r.provider}:${r.provider === "audius" ? r.artistId : r.artist}`;
    if (!wArtist.has(key)) wArtist.set(key, r);
  }
  return {
    ...stats,
    topTracks: stats.topTracks
      .map((t) => {
        if (!t.id.startsWith(W)) return { ...t, track: tById.get(t.id) ?? null, world: null };
        const row = wById.get(t.id.slice(W.length));
        return { ...t, track: null, world: row ? worldRowToDTO(row) : null };
      })
      .filter((t) => t.track || t.world),
    topArtists: stats.topArtists.map((a) => {
      if (a.id.startsWith(W)) {
        const key = a.id.slice(W.length);
        const row = wArtist.get(key);
        const audiusId = key.startsWith("audius:") ? key.slice(7) : null;
        return { ...a, name: row?.artist ?? "Unknown", slug: "", href: audiusId ? `/world/artist/${audiusId}` : null, imageUrl: row?.artworkUrl ?? "" };
      }
      const art = aById.get(a.id);
      return { ...a, name: art?.name ?? "Unknown", slug: art?.slug ?? "", href: art ? `/artist/${art.slug}` : null, imageUrl: art ? artistImage(art) : "" };
    }),
  };
}

export async function userStats(userId: string, days: number | null, tz = 0) {
  const to = new Date();
  const from = days ? new Date(to.getTime() - days * DAY) : new Date(0);
  const rows = await rowsFor(userId, from, to);
  const effectiveFrom = days ? from : rows.length ? new Date(Math.min(...rows.map((r) => r.playedAt.getTime()))) : new Date(to.getTime() - 30 * DAY);
  return hydrate(userId, computeStats(rows, { from: effectiveFrom, to, timezoneOffsetMinutes: tz }));
}

export async function wrapped(userId: string, period: WrappedPeriod, tz = 0) {
  const range = periodRange(period);
  const rows = await rowsFor(userId, range.from, range.to);
  const stats = await hydrate(userId, computeStats(rows, { ...range, timezoneOffsetMinutes: tz, topN: 5 }));
  // Discoveries: tracks first played inside the period.
  const ids = [...new Set(rows.map((r) => r.trackId))];
  const [before, beforeWorld] = await Promise.all([
    prisma.playEvent.findMany({ where: { userId, playedAt: { lt: range.from }, trackId: { in: ids.filter((i) => !i.startsWith(W)) } }, select: { trackId: true }, distinct: ["trackId"] }),
    prisma.worldPlay.findMany({ where: { userId, playedAt: { lt: range.from }, worldTrackId: { in: ids.filter((i) => i.startsWith(W)).map((i) => i.slice(W.length)) } }, select: { worldTrackId: true }, distinct: ["worldTrackId"] }),
  ]);
  const known = new Set([...before.map((b) => b.trackId), ...beforeWorld.map((b) => W + b.worldTrackId)]);
  const discoveries = new Set(rows.map((r) => r.trackId).filter((id) => !known.has(id))).size;
  return { period, label: range.label, from: range.from.toISOString(), to: range.to.toISOString(), persona: wrappedPersona(stats), discoveries, ...stats, daily: undefined };
}

/** Artist keys (as rowsFor builds them) the listener played before `from`. */
async function artistsBefore(userId: string, from: Date): Promise<Set<string>> {
  const [plays, world] = await Promise.all([
    prisma.playEvent.findMany({ where: { userId, playedAt: { lt: from } }, select: { track: { select: { artistId: true } } }, distinct: ["trackId"], take: 20_000 }),
    prisma.worldPlay.findMany({ where: { userId, playedAt: { lt: from } }, select: { worldTrack: { select: { provider: true, artistId: true, artist: true } } }, distinct: ["worldTrackId"], take: 20_000 }),
  ]);
  return new Set([
    ...plays.map((p) => p.track.artistId),
    ...world.map((p) => `${W}${p.worldTrack.provider}:${p.worldTrack.artistId ?? p.worldTrack.artist}`),
  ]);
}

export interface TimelineMonth {
  month: string; // "2026-11"
  minutes: number;
  plays: number;
  topArtist: { name: string; href: string | null; imageUrl: string } | null;
  topTrack: { title: string; artist: string; coverUrl: string } | null;
  /** Artists played for the first time that month (up to 4, most listened first) and how many in all. */
  newArtists: { name: string; href: string | null; imageUrl: string }[];
  newArtistCount: number;
}

/** Month by month: minutes, top artist and song, and artists discovered (catalog + world plays). */
export async function timeline(userId: string, months = 12, tz = 0): Promise<TimelineMonth[]> {
  const now = new Date();
  const local = (d: Date) => new Date(d.getTime() - tz * 60_000);
  const nowLocal = local(now);
  const from = new Date(Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth() - (months - 1), 1) + tz * 60_000);
  const [rows, before] = await Promise.all([rowsFor(userId, from, now), artistsBefore(userId, from)]);
  rows.sort((a, b) => a.playedAt.getTime() - b.playedAt.getTime());
  type Acc = { ms: number; plays: number; artists: Map<string, number>; tracks: Map<string, number>; fresh: Map<string, number> };
  const acc = new Map<string, Acc>();
  const seen = new Set(before);
  for (const r of rows) {
    const d = local(r.playedAt);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    let m = acc.get(key);
    if (!m) acc.set(key, (m = { ms: 0, plays: 0, artists: new Map(), tracks: new Map(), fresh: new Map() }));
    m.ms += r.msPlayed;
    m.plays += 1;
    m.artists.set(r.artistId, (m.artists.get(r.artistId) ?? 0) + r.msPlayed);
    m.tracks.set(r.trackId, (m.tracks.get(r.trackId) ?? 0) + r.msPlayed);
    if (!seen.has(r.artistId)) { seen.add(r.artistId); m.fresh.set(r.artistId, 0); }
    if (m.fresh.has(r.artistId)) m.fresh.set(r.artistId, m.fresh.get(r.artistId)! + r.msPlayed);
  }
  const top = <K>(m: Map<K, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
  const artistIds = new Set<string>();
  const trackIds = new Set<string>();
  for (const m of acc.values()) {
    top(m.artists, 1).forEach((id) => artistIds.add(id));
    top(m.fresh, 4).forEach((id) => artistIds.add(id));
    top(m.tracks, 1).forEach((id) => trackIds.add(id));
  }
  const base = computeStats([], { from, to: now });
  const named = await hydrate(userId, { ...base, topTracks: [...trackIds].map((id) => ({ id, plays: 0, ms: 0 })), topArtists: [...artistIds].map((id) => ({ id, plays: 0, ms: 0 })) });
  const artistById = new Map(named.topArtists.map((a) => [a.id, { name: a.name, href: a.href, imageUrl: a.imageUrl }]));
  const trackById = new Map(named.topTracks.map((t) => [t.id, t.track ? { title: t.track.title, artist: t.track.artist.name, coverUrl: t.track.coverUrl } : t.world ? { title: t.world.title, artist: t.world.artist, coverUrl: t.world.artworkUrl } : null]));
  const out: TimelineMonth[] = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const m = acc.get(key);
    out.push({
      month: key,
      minutes: m ? Math.round(m.ms / 60_000) : 0,
      plays: m?.plays ?? 0,
      topArtist: m ? artistById.get(top(m.artists, 1)[0] ?? "") ?? null : null,
      topTrack: m ? trackById.get(top(m.tracks, 1)[0] ?? "") ?? null : null,
      newArtists: m ? top(m.fresh, 4).map((id) => artistById.get(id)).filter((a): a is NonNullable<typeof a> => !!a && a.name !== "Unknown") : [],
      newArtistCount: m?.fresh.size ?? 0,
    });
  }
  return out;
}
