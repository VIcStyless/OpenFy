// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { albumInclude, artistInclude, playlistInclude, toAlbum, toArtist, toPlaylist, toTrack, trackInclude } from "@/server/dto";
import { route } from "@/server/http";

export const GET = route({ auth: "required" }, async ({ user }) => {
  const [liked, albums, artists, own, saved] = await Promise.all([
    prisma.likedTrack.findMany({ where: { userId: user.id, track: { status: "PUBLISHED" } }, include: { track: { include: trackInclude } }, orderBy: { createdAt: "desc" } }),
    prisma.savedAlbum.findMany({ where: { userId: user.id }, include: { album: { include: albumInclude } }, orderBy: { createdAt: "desc" } }),
    prisma.followArtist.findMany({ where: { userId: user.id }, include: { artist: { include: artistInclude } }, orderBy: { createdAt: "desc" } }),
    prisma.playlist.findMany({ where: { ownerId: user.id }, include: playlistInclude, orderBy: { updatedAt: "desc" } }),
    prisma.savedPlaylist.findMany({ where: { userId: user.id, playlist: { OR: [{ isPublic: true }, { ownerId: user.id }] } }, include: { playlist: { include: playlistInclude } }, orderBy: { createdAt: "desc" } }),
  ]);
  const likedSet = new Set(liked.map((l) => l.trackId));
  return {
    liked: liked.map((l) => ({ ...toTrack(l.track, likedSet), likedAt: l.createdAt.toISOString() })),
    albums: albums.map((s) => toAlbum(s.album)),
    artists: artists.map((f) => toArtist(f.artist)),
    playlists: [...own.map((p) => toPlaylist(p, user.id)), ...saved.map((s) => ({ ...toPlaylist(s.playlist, user.id), saved: true }))],
  };
});
