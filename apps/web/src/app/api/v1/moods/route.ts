// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { route } from "@/server/http";

export const GET = route({ auth: "optional" }, async () => {
  const moods = await prisma.mood.findMany({ include: { _count: { select: { tracks: { where: { status: "PUBLISHED" } } } } }, orderBy: { name: "asc" } });
  return { items: moods.map((m) => ({ slug: m.slug, name: m.name, hue: m.hue, trackCount: m._count.tracks, coverUrl: `/api/v1/art/mood/${m.slug}?hue=${m.hue}` })) };
});
