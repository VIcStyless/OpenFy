// SPDX-License-Identifier: AGPL-3.0-only
// Friends' activity: what people you follow are playing, liking and creating.
import { prisma } from "@openfy/database";
import { playlistCover, toTrack, trackInclude, userAvatar } from "@/server/dto";
import { route } from "@/server/http";

export const GET = route({ auth: "required" }, async ({ user }) => {
  const following = await prisma.follow.findMany({ where: { followerId: user.id, following: { isPublic: true, showActivity: true, status: "ACTIVE" } }, select: { followingId: true } });
  const ids = following.map((f) => f.followingId);
  if (!ids.length) return { items: [], nowPlaying: [] };
  const since = new Date(Date.now() - 14 * 86_400_000);
  const actor = { select: { username: true, displayName: true, avatarHue: true } } as const;
  const [plays, likes, playlists] = await Promise.all([
    prisma.playEvent.findMany({ where: { userId: { in: ids }, playedAt: { gte: since } }, orderBy: { playedAt: "desc" }, take: 60, include: { user: actor, track: { include: trackInclude } } }),
    prisma.likedTrack.findMany({ where: { userId: { in: ids }, createdAt: { gte: since }, track: { status: "PUBLISHED" } }, orderBy: { createdAt: "desc" }, take: 30, include: { user: actor, track: { include: trackInclude } } }),
    prisma.playlist.findMany({ where: { ownerId: { in: ids }, isPublic: true, createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, take: 20, include: { owner: actor } }),
  ]);
  const who = (u: { username: string; displayName: string; avatarHue: number }) => ({ username: u.username, displayName: u.displayName, avatarUrl: userAvatar(u) });
  // Latest play per friend = "now / recently playing" rail.
  const seen = new Set<string>();
  const nowPlaying = plays.filter((p) => !seen.has(p.userId) && seen.add(p.userId)).slice(0, 10).map((p) => ({ user: who(p.user), track: toTrack(p.track), at: p.playedAt.toISOString() }));
  const items = [
    ...likes.map((l) => ({ type: "like" as const, id: `l-${l.userId}-${l.trackId}`, at: l.createdAt.toISOString(), user: who(l.user), track: toTrack(l.track) })),
    ...playlists.map((p) => ({ type: "playlist" as const, id: `p-${p.id}`, at: p.createdAt.toISOString(), user: who(p.owner), playlist: { id: p.id, title: p.title, coverUrl: playlistCover(p) } })),
    ...plays.filter((_, i) => i % 3 === 0).map((p) => ({ type: "play" as const, id: `e-${p.id}`, at: p.playedAt.toISOString(), user: who(p.user), track: toTrack(p.track) })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50);
  return { items, nowPlaying };
});
