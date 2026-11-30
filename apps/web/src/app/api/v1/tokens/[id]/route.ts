// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { notFound, route } from "@/server/http";

export const DELETE = route<{ id: string }>({ auth: "required", sessionOnly: true }, async ({ params, user }) => {
  const { count } = await prisma.apiToken.deleteMany({ where: { id: params.id, userId: user.id } });
  if (!count) throw notFound("Token");
  return { ok: true };
});
