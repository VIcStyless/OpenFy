// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { notFound, route } from "@/server/http";

export const PUT = route<{ id: string }>({ auth: "required", scope: "library:write" }, async ({ params, user }) => {
  if (!(await prisma.artist.findUnique({ where: { id: params.id }, select: { id: true } }))) throw notFound("Artist");
  await prisma.followArtist.upsert({ where: { userId_artistId: { userId: user.id, artistId: params.id } }, create: { userId: user.id, artistId: params.id }, update: {} });
  return { following: true };
});
export const DELETE = route<{ id: string }>({ auth: "required", scope: "library:write" }, async ({ params, user }) => {
  await prisma.followArtist.deleteMany({ where: { userId: user.id, artistId: params.id } });
  return { following: false };
});
