// SPDX-License-Identifier: AGPL-3.0-only
// Personalised home feed.
import { prisma } from "@openfy/database";
import { albumInclude, playlistInclude, PUBLISHED, toAlbum, toPlaylist, toTracks, trackInclude, tracksByIds } from "@/server/dto";
import { route } from "@/server/http";
import { discover, trending } from "@/server/services/recs";

export const GET = route({ auth: "optional" }, async ({ user }) => {
  const [recs, trend, newReleases, editorial] = await Promise.all([
    discover(user?.id ?? null, 12),
    trending(10),
    prisma.album.findMany({ where: { tracks: { some: PUBLISHED } }, include: albumInclude, orderBy: { releaseDate: "desc" }, take: 8 }),
    prisma.playlist.findMany({ where: { isPublic: true, owner: { username: "openfy" } }, include: playlistInclude, orderBy: { createdAt: "asc" }, take: 8 }),
  ]);
  let recent: Awaited<ReturnType<typeof toTracks>> = [];
  let yourPlaylists: ReturnType<typeof toPlaylist>[] = [];
  if (user) {
    const plays = await prisma.playEvent.findMany({ where: { userId: user.id }, orderBy: { playedAt: "desc" }, take: 60, select: { trackId: true } });
    const ids = [...new Set(plays.map((p) => p.trackId))].slice(0, 12);
    recent = await tracksByIds(ids, user.id);
    const mine = await prisma.playlist.findMany({ where: { ownerId: user.id }, include: playlistInclude, orderBy: { updatedAt: "desc" }, take: 6 });
    yourPlaylists = mine.map((p) => toPlaylist(p, user.id));
  }
  const hour = new Date().getHours();
  return {
    greeting: hour < 5 ? "Late night listening" : hour < 12 ? "Good morning" : hour < 19 ? "Good afternoon" : "Good evening",
    recent,
    forYou: await tracksByIds(recs.map((r) => r.trackId), user?.id),
    forYouReasons: Object.fromEntries(recs.map((r) => [r.trackId, r.reasons])),
    trending: await tracksByIds(trend.map((t) => t.trackId), user?.id),
    newReleases: newReleases.map(toAlbum),
    editorial: editorial.map((p) => toPlaylist(p, user?.id)),
    yourPlaylists,
  };
});
