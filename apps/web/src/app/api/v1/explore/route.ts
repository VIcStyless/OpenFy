// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { artistInclude, PUBLISHED, toArtist, toTracks, trackInclude, tracksByIds } from "@/server/dto";
import { route } from "@/server/http";
import { trending } from "@/server/services/recs";

export const GET = route({ auth: "optional" }, async ({ user }) => {
  const [genres, moods, trend, fresh, artists, chart] = await Promise.all([
    prisma.genre.findMany({ include: { _count: { select: { tracks: { where: PUBLISHED } } } }, orderBy: { name: "asc" } }),
    prisma.mood.findMany({ include: { _count: { select: { tracks: { where: PUBLISHED } } } }, orderBy: { name: "asc" } }),
    trending(12),
    prisma.track.findMany({ where: PUBLISHED, include: trackInclude, orderBy: { releaseDate: "desc" }, take: 10 }),
    prisma.artist.findMany({ where: { tracks: { some: PUBLISHED } }, include: artistInclude, take: 12 }),
    prisma.track.findMany({ where: PUBLISHED, include: trackInclude, orderBy: { playCount: "desc" }, take: 20 }),
  ]);
  return {
    genres: genres.map((g) => ({ slug: g.slug, name: g.name, hue: g.hue, trackCount: g._count.tracks })),
    moods: moods.map((m) => ({ slug: m.slug, name: m.name, hue: m.hue, trackCount: m._count.tracks })),
    trending: await tracksByIds(trend.map((t) => t.trackId), user?.id),
    fresh: await toTracks(fresh, user?.id),
    chart: await toTracks(chart, user?.id),
    artists: artists.map(toArtist).sort((a, b) => b.monthlyListeners - a.monthlyListeners),
  };
});
