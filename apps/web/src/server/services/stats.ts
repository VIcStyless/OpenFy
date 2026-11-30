// SPDX-License-Identifier: AGPL-3.0-only
import "server-only";
import { prisma } from "@openfy/database";
import { computeStats, periodRange, wrappedPersona, type WrappedPeriod } from "@openfy/shared";
import { artistImage, tracksByIds } from "../dto";

const DAY = 86_400_000;

async function rowsFor(userId: string, from: Date, to: Date) {
  const plays = await prisma.playEvent.findMany({
    where: { userId, playedAt: { gte: from, lte: to } },
    select: { trackId: true, playedAt: true, msPlayed: true, track: { select: { artistId: true, genre: { select: { slug: true } }, moods: { select: { slug: true } } } } },
    take: 50_000,
  });
  return plays.map((p) => ({ trackId: p.trackId, artistId: p.track.artistId, genre: p.track.genre?.slug ?? null, moods: p.track.moods.map((m) => m.slug), playedAt: p.playedAt, msPlayed: p.msPlayed }));
}

async function hydrate(userId: string, stats: ReturnType<typeof computeStats>) {
  const [tracks, artists] = await Promise.all([
    tracksByIds(stats.topTracks.map((t) => t.id), userId),
    prisma.artist.findMany({ where: { id: { in: stats.topArtists.map((a) => a.id) } }, select: { id: true, name: true, slug: true, imageUrl: true, hue: true } }),
  ]);
  const tById = new Map(tracks.map((t) => [t.id, t]));
  const aById = new Map(artists.map((a) => [a.id, a]));
  return {
    ...stats,
    topTracks: stats.topTracks.map((t) => ({ ...t, track: tById.get(t.id) ?? null })).filter((t) => t.track),
    topArtists: stats.topArtists.map((a) => {
      const art = aById.get(a.id);
      return { ...a, name: art?.name ?? "Unknown", slug: art?.slug ?? "", imageUrl: art ? artistImage(art) : "" };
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
  const before = await prisma.playEvent.findMany({
    where: { userId, playedAt: { lt: range.from }, trackId: { in: [...new Set(rows.map((r) => r.trackId))] } },
    select: { trackId: true },
    distinct: ["trackId"],
  });
  const known = new Set(before.map((b) => b.trackId));
  const discoveries = new Set(rows.map((r) => r.trackId).filter((id) => !known.has(id))).size;
  return { period, label: range.label, from: range.from.toISOString(), to: range.to.toISOString(), persona: wrappedPersona(stats), discoveries, ...stats, daily: undefined };
}
