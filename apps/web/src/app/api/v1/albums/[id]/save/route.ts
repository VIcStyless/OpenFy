// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { notFound, route } from "@/server/http";

export const PUT = route<{ id: string }>({ auth: "required", scope: "library:write" }, async ({ params, user }) => {
  if (!(await prisma.album.findUnique({ where: { id: params.id }, select: { id: true } }))) throw notFound("Album");
  await prisma.savedAlbum.upsert({ where: { userId_albumId: { userId: user.id, albumId: params.id } }, create: { userId: user.id, albumId: params.id }, update: {} });
  return { saved: true };
});
export const DELETE = route<{ id: string }>({ auth: "required", scope: "library:write" }, async ({ params, user }) => {
  await prisma.savedAlbum.deleteMany({ where: { userId: user.id, albumId: params.id } });
  return { saved: false };
});
