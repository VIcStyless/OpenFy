// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { route } from "@/server/http";

export const GET = route({ permission: "logs:read" }, async () => {
  const [errors, audit] = await Promise.all([
    prisma.errorLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { actor: { select: { username: true } } } }),
  ]);
  return {
    errors: errors.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
    audit: audit.map((a) => ({ id: a.id, action: a.action, target: a.target, meta: a.meta, actor: a.actor?.username ?? "system", createdAt: a.createdAt.toISOString() })),
  };
});
