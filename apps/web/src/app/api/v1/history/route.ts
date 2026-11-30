// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { toTrack, trackInclude, likedSet } from "@/server/dto";
import { paging, route } from "@/server/http";

export const GET = route({ auth: "required" }, async ({ req, user }) => {
  const { limit, offset, next } = paging(req, 100, 50);
  const rows = await prisma.playEvent.findMany({ where: { userId: user.id }, orderBy: { playedAt: "desc" }, skip: offset, take: limit + 1, include: { track: { include: trackInclude } } });
  const liked = await likedSet(user.id, rows.map((r) => r.trackId));
  return {
    items: rows.slice(0, limit).map((r) => ({ id: r.id, playedAt: r.playedAt.toISOString(), msPlayed: r.msPlayed, completed: r.completed, source: r.source, track: toTrack(r.track, liked) })),
    nextCursor: next(rows.length),
  };
});

/** Clears listening history (affects stats & recommendations). */
export const DELETE = route({ auth: "required", sessionOnly: true }, async ({ user }) => {
  const { count } = await prisma.playEvent.deleteMany({ where: { userId: user.id } });
  return { deleted: count };
});
