// SPDX-License-Identifier: AGPL-3.0-only
import { prisma, type Prisma } from "@openfy/database";
import { PUBLISHED, toTracks, trackInclude } from "@/server/dto";
import { paging, route } from "@/server/http";

export const GET = route({ auth: "optional" }, async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const { limit, offset, next } = paging(req, 100, 30);
  const where: Prisma.TrackWhereInput = { ...PUBLISHED };
  if (sp.get("genre")) where.genre = { slug: sp.get("genre")! };
  if (sp.get("mood")) where.moods = { some: { slug: sp.get("mood")! } };
  if (sp.get("artist")) where.artistId = sp.get("artist")!;
  if (sp.get("q")) where.title = { contains: sp.get("q")!.slice(0, 100), mode: "insensitive" };
  const sort = sp.get("sort");
  const orderBy: Prisma.TrackOrderByWithRelationInput[] =
    sort === "new" ? [{ releaseDate: "desc" }, { id: "asc" }] : sort === "title" ? [{ title: "asc" }] : [{ playCount: "desc" }, { id: "asc" }];
  const rows = await prisma.track.findMany({ where, include: trackInclude, orderBy, skip: offset, take: limit + 1 });
  return { items: await toTracks(rows.slice(0, limit), user?.id), nextCursor: next(rows.length) };
});
