// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { albumUpsertSchema } from "@openfy/shared";
import { body, notFound, route } from "@/server/http";
import { audit } from "@/server/log";

export const PATCH = route<{ id: string }>({ permission: "catalog:write" }, async ({ req, params, user }) => {
  const input = await body(req, albumUpsertSchema.partial());
  const a = await prisma.album.update({ where: { id: params.id }, data: input }).catch(() => null);
  if (!a) throw notFound("Album");
  await audit(user.id, "album.update", `album:${a.id}`, input);
  return { ok: true };
});
