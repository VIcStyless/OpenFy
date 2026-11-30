// SPDX-License-Identifier: AGPL-3.0-only
import { prisma, type Prisma } from "@openfy/database";
import { toPublicUser } from "@/server/dto";
import { paging, route } from "@/server/http";

export const GET = route({ permission: "users:read" }, async ({ req }) => {
  const { limit, offset, next } = paging(req, 100, 25);
  const q = req.nextUrl.searchParams.get("q")?.slice(0, 100);
  const where: Prisma.UserWhereInput = q ? { OR: [{ username: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { displayName: { contains: q, mode: "insensitive" } }] } : {};
  const [rows, total] = await Promise.all([
    prisma.user.findMany({ where, orderBy: { createdAt: "desc" }, skip: offset, take: limit + 1, include: { _count: { select: { plays: true, playlists: true } } } }),
    prisma.user.count({ where }),
  ]);
  return {
    total,
    items: rows.slice(0, limit).map((u) => ({ ...toPublicUser(u), email: u.email, status: u.status, lastSeenAt: u.lastSeenAt?.toISOString() ?? null, plays: u._count.plays, playlists: u._count.playlists })),
    nextCursor: next(rows.length),
  };
});
