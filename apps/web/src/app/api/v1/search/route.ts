// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { albumInclude, artistInclude, playlistInclude, PUBLISHED, toAlbum, toArtist, toPlaylist, toPublicUser, toTracks, trackInclude } from "@/server/dto";
import { route } from "@/server/http";

export const GET = route({ auth: "optional", limit: { name: "search", max: 120, windowSec: 60 } }, async ({ req, user }) => {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  const type = req.nextUrl.searchParams.get("type") ?? "all";
  if (!q) return { tracks: [], artists: [], albums: [], playlists: [], users: [] };
  const take = type === "all" ? 8 : 40;
  const c = { contains: q, mode: "insensitive" as const };
  const want = (t: string) => type === "all" || type === t;
  const [tracks, artists, albums, playlists, users] = await Promise.all([
    want("tracks") ? prisma.track.findMany({ where: { ...PUBLISHED, OR: [{ title: c }, { artist: { name: c } }, { album: { title: c } }, { genre: { name: c } }, { moods: { some: { name: c } } }] }, include: trackInclude, orderBy: { playCount: "desc" }, take }) : [],
    want("artists") ? prisma.artist.findMany({ where: { name: c, tracks: { some: PUBLISHED } }, include: artistInclude, take }) : [],
    want("albums") ? prisma.album.findMany({ where: { OR: [{ title: c }, { artist: { name: c } }], tracks: { some: PUBLISHED } }, include: albumInclude, take }) : [],
    want("playlists") ? prisma.playlist.findMany({ where: { isPublic: true, OR: [{ title: c }, { description: c }] }, include: playlistInclude, take }) : [],
    want("users") ? prisma.user.findMany({ where: { isPublic: true, status: "ACTIVE", OR: [{ username: c }, { displayName: c }] }, take }) : [],
  ]);
  return {
    tracks: await toTracks(tracks, user?.id),
    artists: artists.map(toArtist),
    albums: albums.map(toAlbum),
    playlists: playlists.map((p) => toPlaylist(p, user?.id)),
    users: users.map(toPublicUser),
  };
});
