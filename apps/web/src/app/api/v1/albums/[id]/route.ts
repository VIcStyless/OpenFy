// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { albumInclude, PUBLISHED, toAlbum, toTracks, trackInclude } from "@/server/dto";
import { notFound, route } from "@/server/http";

export const GET = route<{ id: string }>({ auth: "optional" }, async ({ params, user }) => {
  const a = await prisma.album.findFirst({ where: { OR: [{ id: params.id }, { slug: params.id }] }, include: albumInclude });
  if (!a || a.tracks.length === 0) throw notFound("Album");
  const tracks = await prisma.track.findMany({ where: { albumId: a.id, ...PUBLISHED }, include: trackInclude, orderBy: [{ discNumber: "asc" }, { trackNumber: "asc" }] });
  const saved = user ? !!(await prisma.savedAlbum.findUnique({ where: { userId_albumId: { userId: user.id, albumId: a.id } } })) : undefined;
  const more = await prisma.album.findMany({ where: { artistId: a.artistId, id: { not: a.id }, tracks: { some: PUBLISHED } }, include: albumInclude, take: 6, orderBy: { releaseDate: "desc" } });
  return { album: { ...toAlbum(a), tracks: await toTracks(tracks, user?.id), saved }, moreByArtist: more.map(toAlbum) };
});
