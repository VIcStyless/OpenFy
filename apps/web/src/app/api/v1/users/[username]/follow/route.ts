// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import type { UserSettings } from "@openfy/shared";
import { badRequest, notFound, route } from "@/server/http";

async function target(username: string) {
  const u = await prisma.user.findUnique({ where: { username: username.toLowerCase() }, select: { id: true, settings: true, status: true } });
  if (!u || u.status === "SUSPENDED") throw notFound("User");
  return u;
}

export const PUT = route<{ username: string }>({ auth: "required", scope: "library:write", limit: { name: "follow", max: 120, windowSec: 3600 } }, async ({ params, user }) => {
  const t = await target(params.username);
  if (t.id === user.id) throw badRequest("You can't follow yourself");
  const existing = await prisma.follow.findUnique({ where: { followerId_followingId: { followerId: user.id, followingId: t.id } } });
  if (!existing) {
    await prisma.follow.create({ data: { followerId: user.id, followingId: t.id } });
    if ((t.settings as Partial<UserSettings>).notifyFollows !== false) {
      await prisma.notification.create({ data: { userId: t.id, type: "follow", data: { username: user.username, displayName: user.displayName } } });
    }
  }
  return { following: true };
});

export const DELETE = route<{ username: string }>({ auth: "required", scope: "library:write" }, async ({ params, user }) => {
  const t = await target(params.username);
  await prisma.follow.deleteMany({ where: { followerId: user.id, followingId: t.id } });
  return { following: false };
});
