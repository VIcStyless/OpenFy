// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { route } from "@/server/http";

export const GET = route({ auth: "required", sessionOnly: true }, async ({ user }) => {
  const sessions = await prisma.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { lastUsedAt: "desc" }, select: { id: true, userAgent: true, createdAt: true, lastUsedAt: true } });
  return { sessions };
});

/** Signs out all sessions (including this one). */
export const DELETE = route({ auth: "required", sessionOnly: true }, async ({ user }) => {
  await prisma.session.deleteMany({ where: { userId: user.id } });
  return { ok: true };
});
