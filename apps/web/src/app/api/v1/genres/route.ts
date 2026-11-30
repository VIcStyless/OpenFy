// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { route } from "@/server/http";

export const GET = route({ auth: "optional" }, async () => {
  const genres = await prisma.genre.findMany({ include: { _count: { select: { tracks: { where: { status: "PUBLISHED" } } } } }, orderBy: { name: "asc" } });
  return { items: genres.map((g) => ({ slug: g.slug, name: g.name, hue: g.hue, trackCount: g._count.tracks, coverUrl: `/api/v1/art/genre/${g.slug}?hue=${g.hue}` })) };
});
