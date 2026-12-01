// SPDX-License-Identifier: AGPL-3.0-only
// Audius artists the user follows.
import { prisma } from "@openfy/database";
import { route } from "@/server/http";

export const GET = route({ auth: "required" }, async ({ user }) => {
  const rows = await prisma.worldFollow.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 500 });
  return { items: rows.map((r) => ({ provider: r.provider, artistId: r.artistId, name: r.name, avatarUrl: r.avatarUrl, followedAt: r.createdAt.toISOString() })) };
});
