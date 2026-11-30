// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { notFound, route } from "@/server/http";

export const PUT = route<{ id: string }>({ auth: "required", scope: "library:write" }, async ({ params, user }) => {
  const t = await prisma.track.findFirst({ where: { id: params.id, status: "PUBLISHED" }, select: { id: true } });
  if (!t) throw notFound("Track");
  await prisma.likedTrack.upsert({ where: { userId_trackId: { userId: user.id, trackId: t.id } }, create: { userId: user.id, trackId: t.id }, update: {} });
  return { liked: true };
});

export const DELETE = route<{ id: string }>({ auth: "required", scope: "library:write" }, async ({ params, user }) => {
  await prisma.likedTrack.deleteMany({ where: { userId: user.id, trackId: params.id } });
  return { liked: false };
});
