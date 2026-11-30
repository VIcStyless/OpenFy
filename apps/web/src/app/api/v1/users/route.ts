// SPDX-License-Identifier: AGPL-3.0-only
// Suggested people: users followed by people you follow, then most-followed public users.
import { prisma } from "@openfy/database";
import { toPublicUser } from "@/server/dto";
import { route } from "@/server/http";

export const GET = route({ auth: "optional" }, async ({ user }) => {
  const exclude = user ? [user.id, ...(await prisma.follow.findMany({ where: { followerId: user.id }, select: { followingId: true } })).map((f) => f.followingId)] : [];
  const fof = user
    ? await prisma.follow.groupBy({ by: ["followingId"], where: { follower: { followers: { some: { followerId: user.id } } }, followingId: { notIn: exclude } }, _count: { followingId: true }, orderBy: { _count: { followingId: "desc" } }, take: 8 })
    : [];
  const ids = fof.map((f) => f.followingId);
  const more = await prisma.user.findMany({ where: { isPublic: true, status: "ACTIVE", id: { notIn: [...exclude, ...ids] } }, orderBy: { followers: { _count: "desc" } }, take: 8 - ids.length > 0 ? 8 - ids.length : 0 });
  const users = [...(await prisma.user.findMany({ where: { id: { in: ids }, isPublic: true, status: "ACTIVE" } })), ...more];
  const counts = await prisma.follow.groupBy({ by: ["followingId"], where: { followingId: { in: users.map((u) => u.id) } }, _count: { followingId: true } });
  return { items: users.map((u) => ({ ...toPublicUser(u), followers: counts.find((c) => c.followingId === u.id)?._count.followingId ?? 0, mutual: ids.includes(u.id) })) };
});
