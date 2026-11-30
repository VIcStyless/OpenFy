// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { reportResolveSchema } from "@openfy/shared";
import { body, notFound, route } from "@/server/http";
import { audit } from "@/server/log";
import { invalidateFeatures } from "@/server/services/features";

export const PATCH = route<{ id: string }>({ permission: "reports:review" }, async ({ req, params, user }) => {
  const input = await body(req, reportResolveSchema);
  const r = await prisma.report.findUnique({ where: { id: params.id } });
  if (!r) throw notFound("Report");
  if (input.takedown && input.status === "RESOLVED") {
    if (r.targetType === "track") await prisma.track.update({ where: { id: r.targetId }, data: { status: "TAKEDOWN" } }).catch(() => undefined);
    if (r.targetType === "playlist") await prisma.playlist.update({ where: { id: r.targetId }, data: { isPublic: false } }).catch(() => undefined);
    if (r.targetType === "user") {
      await prisma.user.update({ where: { id: r.targetId }, data: { status: "SUSPENDED" } }).catch(() => undefined);
      await prisma.session.deleteMany({ where: { userId: r.targetId } });
    }
    invalidateFeatures();
  }
  await prisma.report.update({ where: { id: r.id }, data: { status: input.status, resolution: input.resolution, resolvedById: user.id, resolvedAt: new Date() } });
  await audit(user.id, "report.resolve", `report:${r.id}`, input);
  return { ok: true };
});
