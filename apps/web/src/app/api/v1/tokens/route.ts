// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { apiTokenCreateSchema } from "@openfy/shared";
import { newApiToken } from "@/server/auth";
import { badRequest, body, route } from "@/server/http";

export const GET = route({ auth: "required", sessionOnly: true }, async ({ user }) => {
  const items = await prisma.apiToken.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, prefix: true, scopes: true, createdAt: true, lastUsedAt: true, expiresAt: true } });
  return { items };
});

export const POST = route({ auth: "required", sessionOnly: true, limit: { name: "token", max: 20, windowSec: 3600 } }, async ({ req, user }) => {
  const input = await body(req, apiTokenCreateSchema);
  if ((await prisma.apiToken.count({ where: { userId: user.id } })) >= 20) throw badRequest("Token limit reached (20). Revoke an old token first.");
  const t = newApiToken();
  const row = await prisma.apiToken.create({
    data: { userId: user.id, name: input.name, tokenHash: t.hash, prefix: t.prefix, scopes: input.scopes, expiresAt: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000) : null },
  });
  // The raw token is shown exactly once; only its hash is stored.
  return { token: t.raw, item: { id: row.id, name: row.name, prefix: row.prefix, scopes: row.scopes, createdAt: row.createdAt, expiresAt: row.expiresAt } };
});
