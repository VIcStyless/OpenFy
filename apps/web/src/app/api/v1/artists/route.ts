// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { artistInclude, toArtist } from "@/server/dto";
import { paging, route } from "@/server/http";

export const GET = route({ auth: "optional" }, async ({ req }) => {
  const { limit, offset, next } = paging(req);
  const rows = await prisma.artist.findMany({ where: { tracks: { some: { status: "PUBLISHED" } } }, include: artistInclude, orderBy: [{ name: "asc" }], skip: offset, take: limit + 1 });
  return { items: rows.slice(0, limit).map(toArtist), nextCursor: next(rows.length) };
});
