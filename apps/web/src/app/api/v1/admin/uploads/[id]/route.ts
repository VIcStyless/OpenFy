// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { can } from "@openfy/shared";
import { z } from "zod";
import { body, forbidden, notFound, route } from "@/server/http";
import { audit } from "@/server/log";
import { invalidateFeatures } from "@/server/services/features";

export const PATCH = route<{ id: string }>({ permission: "uploads:review" }, async ({ req, params, user }) => {
  const input = await body(req, z.object({ decision: z.enum(["publish", "reject"]), note: z.string().max(500).default("") }));
  const up = await prisma.upload.findUnique({ where: { id: params.id } });
  if (!up) throw notFound("Upload");
  if (input.decision === "publish" && !can(user.role, "catalog:publish")) throw forbidden("Only administrators can publish");
  await prisma.upload.update({ where: { id: up.id }, data: { status: input.decision === "publish" ? "PUBLISHED" : "REJECTED", note: input.note } });
  if (up.trackId) await prisma.track.update({ where: { id: up.trackId }, data: { status: input.decision === "publish" ? "PUBLISHED" : "DRAFT" } });
  await prisma.notification.create({ data: { userId: up.userId, type: "upload", data: { decision: input.decision, name: up.originalName, note: input.note } } });
  await audit(user.id, `upload.${input.decision}`, `upload:${up.id}`, { note: input.note });
  invalidateFeatures();
  return { ok: true };
});
