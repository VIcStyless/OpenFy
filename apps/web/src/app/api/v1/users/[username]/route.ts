// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { artistImage, playlistInclude, toPlaylist, toPublicUser, tracksByIds } from "@/server/dto";
import { notFound, route } from "@/server/http";

export const GET = route<{ username: string }>({ auth: "optional" }, async ({ params, user }) => {
  const u = await prisma.user.findUnique({ where: { username: params.username.toLowerCase() }, include: { _count: { select: { followers: true, following: true } } } });
  if (!u || u.status === "SUSPENDED") throw notFound("User");
  const isSelf = user?.id === u.id;
  const base = { ...toPublicUser(u), followers: u._count.followers, following: u._count.following };
  if (!u.isPublic && !isSelf) return { user: base, private: true, playlists: [], topArtists: [], recent: [] };
  const [playlists, isFollowing, followsYou] = await Promise.all([
    prisma.playlist.findMany({ where: { ownerId: u.id, ...(isSelf ? {} : { isPublic: true }) }, include: playlistInclude, orderBy: { updatedAt: "desc" }, take: 24 }),
    user && !isSelf ? prisma.follow.findUnique({ where: { followerId_followingId: { followerId: user.id, followingId: u.id } } }) : null,
    user && !isSelf ? prisma.follow.findUnique({ where: { followerId_followingId: { followerId: u.id, followingId: user.id } } }) : null,
  ]);
  let topArtists: { id: string; name: string; slug: string; imageUrl: string; plays: number }[] = [];
  let recent: Awaited<ReturnType<typeof tracksByIds>> = [];
  if (u.showActivity || isSelf) {
    const grouped = await prisma.playEvent.groupBy({ by: ["trackId"], where: { userId: u.id, playedAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, _count: { trackId: true } });
    const tracks = await prisma.track.findMany({ where: { id: { in: grouped.map((g) => g.trackId) } }, select: { id: true, artist: { select: { id: true, name: true, slug: true, imageUrl: true, hue: true } } } });
    const counts = new Map<string, { a: (typeof tracks)[number]["artist"]; plays: number }>();
    for (const g of grouped) {
      const t = tracks.find((x) => x.id === g.trackId);
      if (!t) continue;
      const c = counts.get(t.artist.id) ?? { a: t.artist, plays: 0 };
      c.plays += g._count.trackId;
      counts.set(t.artist.id, c);
    }
    topArtists = [...counts.values()].sort((a, b) => b.plays - a.plays).slice(0, 6).map(({ a, plays }) => ({ id: a.id, name: a.name, slug: a.slug, imageUrl: artistImage(a), plays }));
    const plays = await prisma.playEvent.findMany({ where: { userId: u.id }, orderBy: { playedAt: "desc" }, take: 40, select: { trackId: true } });
    recent = await tracksByIds([...new Set(plays.map((p) => p.trackId))].slice(0, 8), user?.id);
  }
  return {
    user: { ...base, isFollowing: user && !isSelf ? !!isFollowing : undefined, followsYou: !!followsYou },
    isSelf,
    playlists: playlists.map((p) => toPlaylist(p, user?.id)),
    topArtists,
    recent,
  };
});
