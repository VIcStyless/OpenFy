// SPDX-License-Identifier: AGPL-3.0-only
import { prisma, type Prisma } from "@openfy/database";
import { albumInclude, toAlbum } from "@/server/dto";
import { paging, route } from "@/server/http";

export const GET = route({ auth: "optional" }, async ({ req }) => {
  const { limit, offset, next } = paging(req);
  const sp = req.nextUrl.searchParams;
  const where: Prisma.AlbumWhereInput = { tracks: { some: { status: "PUBLISHED" } } };
  if (sp.get("artist")) where.artistId = sp.get("artist")!;
  if (sp.get("genre")) where.tracks = { some: { status: "PUBLISHED", genre: { slug: sp.get("genre")! } } };
  const rows = await prisma.album.findMany({ where, include: albumInclude, orderBy: [{ releaseDate: "desc" }, { id: "asc" }], skip: offset, take: limit + 1 });
  return { items: rows.slice(0, limit).map(toAlbum), nextCursor: next(rows.length) };
});
