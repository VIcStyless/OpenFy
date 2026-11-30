// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { route } from "@/server/http";

export const GET = route({ auth: "required" }, async ({ user }) => {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return { unread, items: items.map((n) => ({ id: n.id, type: n.type, data: n.data, read: !!n.readAt, createdAt: n.createdAt.toISOString() })) };
});

export const POST = route({ auth: "required", sessionOnly: true }, async ({ user }) => {
  await prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  return { ok: true };
});
