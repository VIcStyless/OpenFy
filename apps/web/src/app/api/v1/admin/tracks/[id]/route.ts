// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { CAMELOT, can, trackUpdateSchema } from "@openfy/shared";
import { body, forbidden, notFound, route } from "@/server/http";
import { audit } from "@/server/log";
import { invalidateFeatures } from "@/server/services/features";
import { storage } from "@/server/storage";

export const PATCH = route<{ id: string }>({ auth: "required", sessionOnly: true }, async ({ req, params, user }) => {
  const t = await prisma.track.findUnique({ where: { id: params.id } });
  if (!t) throw notFound("Track");
  const input = await body(req, trackUpdateSchema);
  const staff = can(user.role, "catalog:write");
  const isOwnDraft = t.uploadedById === user.id && t.status === "DRAFT" && can(user.role, "uploads:create");
  if (!staff && !isOwnDraft) throw forbidden();
  if (input.status && input.status !== t.status && !can(user.role, "catalog:publish")) throw forbidden("Only administrators can publish or take down tracks");
  if (input.artistId && !staff) throw forbidden();
  const { genreSlug, moodSlugs, musicalKey, ...rest } = input;
  const genre = genreSlug ? await prisma.genre.findUnique({ where: { slug: genreSlug } }) : undefined;
  await prisma.track.update({
    where: { id: t.id },
    data: {
      ...rest,
      license: rest.license as "CC0" | undefined,
      ...(musicalKey !== undefined ? { musicalKey, camelotKey: musicalKey ? (CAMELOT[musicalKey] ?? null) : null } : {}),
      ...(genreSlug !== undefined ? { genreId: genre?.id ?? null } : {}),
      ...(moodSlugs ? { moods: { set: moodSlugs.map((slug) => ({ slug })) } } : {}),
    },
  });
  if (input.status === "PUBLISHED") await prisma.upload.updateMany({ where: { trackId: t.id }, data: { status: "PUBLISHED" } });
  await audit(user.id, "track.update", `track:${t.id}`, input);
  invalidateFeatures();
  return { ok: true };
});

export const DELETE = route<{ id: string }>({ permission: "catalog:write" }, async ({ params, user }) => {
  const t = await prisma.track.findUnique({ where: { id: params.id } });
  if (!t) throw notFound("Track");
  await prisma.track.delete({ where: { id: t.id } });
  if (!t.audioKey.startsWith("audio/demo/")) await storage().delete(t.audioKey).catch(() => undefined);
  await audit(user.id, "track.delete", `track:${t.id}`, { title: t.title });
  invalidateFeatures();
  return { ok: true };
});
