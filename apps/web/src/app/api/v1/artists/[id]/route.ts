// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { albumInclude, artistInclude, PUBLISHED, toAlbum, toArtist, toTracks, trackInclude } from "@/server/dto";
import { notFound, route } from "@/server/http";
import { catalogFeatures } from "@/server/services/features";
import { audioSimilarity, audioVector } from "@openfy/shared";

export const GET = route<{ id: string }>({ auth: "optional" }, async ({ params, user }) => {
  const a = await prisma.artist.findFirst({ where: { OR: [{ id: params.id }, { slug: params.id }] }, include: artistInclude });
  if (!a) throw notFound("Artist");
  const [top, albums, following] = await Promise.all([
    prisma.track.findMany({ where: { artistId: a.id, ...PUBLISHED }, include: trackInclude, orderBy: { playCount: "desc" }, take: 10 }),
    prisma.album.findMany({ where: { artistId: a.id, tracks: { some: PUBLISHED } }, include: albumInclude, orderBy: { releaseDate: "desc" } }),
    user ? prisma.followArtist.findUnique({ where: { userId_artistId: { userId: user.id, artistId: a.id } } }) : null,
  ]);
  // "Fans also like": artists whose sound is closest to this artist's average.
  const { tracks } = await catalogFeatures();
  const vec = (ts: typeof tracks) => { const v = ts.map(audioVector); return v[0]!.map((_, i) => v.reduce((s, x) => s + x[i]!, 0) / v.length); };
  const mine = tracks.filter((t) => t.artistId === a.id);
  const byArtist = new Map<string, typeof tracks>();
  for (const t of tracks) if (t.artistId !== a.id) byArtist.set(t.artistId, [...(byArtist.get(t.artistId) ?? []), t]);
  const similarIds = mine.length
    ? [...byArtist.entries()].map(([id, ts]) => ({ id, s: audioSimilarity(vec(mine), vec(ts)) + (ts.some((t) => mine.some((m) => m.genre === t.genre)) ? 0.2 : 0) })).sort((x, y) => y.s - x.s).slice(0, 6).map((x) => x.id)
    : [];
  const similar = await prisma.artist.findMany({ where: { id: { in: similarIds } }, include: artistInclude });
  return {
    artist: { ...toArtist(a), following: user ? !!following : undefined },
    topTracks: await toTracks(top, user?.id),
    albums: albums.map(toAlbum),
    similar: similarIds.map((id) => similar.find((s) => s.id === id)).filter((x) => !!x).map((x) => toArtist(x!)),
  };
});
