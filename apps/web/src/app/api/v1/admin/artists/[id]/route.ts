// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { artistUpsertSchema } from "@openfy/shared";
import { z } from "zod";
import { badRequest, body, notFound, route } from "@/server/http";
import { audit } from "@/server/log";

export const PATCH = route<{ id: string }>({ permission: "catalog:write" }, async ({ req, params, user }) => {
  const input = await body(req, artistUpsertSchema.partial().extend({ linkUsername: z.string().max(24).nullable().optional() }));
  const { linkUsername, ...rest } = input;
  let userId: string | null | undefined;
  if (linkUsername !== undefined) {
    if (linkUsername === null || linkUsername === "") userId = null;
    else {
      const u = await prisma.user.findUnique({ where: { username: linkUsername.toLowerCase() } });
      if (!u) throw badRequest("No user with that username");
      userId = u.id;
      if (u.role === "USER") await prisma.user.update({ where: { id: u.id }, data: { role: "ARTIST" } });
    }
  }
  const a = await prisma.artist.update({ where: { id: params.id }, data: { ...rest, ...(userId !== undefined ? { userId } : {}) } }).catch(() => null);
  if (!a) throw notFound("Artist");
  await audit(user.id, "artist.update", `artist:${a.id}`, input);
  return { ok: true };
});
