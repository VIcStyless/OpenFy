// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { can } from "@openfy/shared";
import { toTrack, trackInclude, likedSet } from "@/server/dto";
import { notFound, route } from "@/server/http";

export const GET = route<{ id: string }>({ auth: "optional" }, async ({ params, user }) => {
  const t = await prisma.track.findUnique({ where: { id: params.id }, include: { ...trackInclude, } });
  if (!t) throw notFound("Track");
  if (t.status !== "PUBLISHED" && !(user && (can(user.role, "catalog:write") || t.uploadedById === user.id))) throw notFound("Track");
  return { track: { ...toTrack(t, await likedSet(user?.id, [t.id])), lyrics: t.lyrics } };
});
