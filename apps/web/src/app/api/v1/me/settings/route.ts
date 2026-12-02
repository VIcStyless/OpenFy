// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { settingsSchema } from "@openfy/shared";
import { body, route } from "@/server/http";
import { invalidateForYou } from "@/server/services/foryou";
import { meDto } from "@/server/services/me";

export const PATCH = route({ auth: "required", sessionOnly: true }, async ({ req, user }) => {
  const patch = await body(req, settingsSchema);
  const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { settings: true } });
  await prisma.user.update({ where: { id: user.id }, data: { settings: { ...(u.settings as object), ...patch } } });
  // Picked genres change the mix right away instead of after the half-hour cache.
  if (patch.favoriteGenres) invalidateForYou(user.id);
  return { user: await meDto(user.id) };
});
