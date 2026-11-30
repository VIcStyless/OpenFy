// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { route } from "@/server/http";

export const GET = route({ permission: "reports:review" }, async ({ req }) => {
  const status = (req.nextUrl.searchParams.get("status") ?? "OPEN") as "OPEN" | "RESOLVED" | "DISMISSED";
  const rows = await prisma.report.findMany({ where: { status }, orderBy: { createdAt: "desc" }, take: 100, include: { reporter: { select: { username: true } }, resolvedBy: { select: { username: true } } } });
  // Resolve a human-readable label for each target.
  const label = async (type: string, id: string) => {
    if (type === "track") return (await prisma.track.findUnique({ where: { id }, select: { title: true } }))?.title;
    if (type === "playlist") return (await prisma.playlist.findUnique({ where: { id }, select: { title: true } }))?.title;
    if (type === "user") return (await prisma.user.findUnique({ where: { id }, select: { username: true } }))?.username;
    if (type === "artist") return (await prisma.artist.findUnique({ where: { id }, select: { name: true } }))?.name;
    if (type === "album") return (await prisma.album.findUnique({ where: { id }, select: { title: true } }))?.title;
  };
  return { items: await Promise.all(rows.map(async (r) => ({ id: r.id, targetType: r.targetType, targetId: r.targetId, targetLabel: (await label(r.targetType, r.targetId)) ?? "(deleted)", reason: r.reason, details: r.details, status: r.status, resolution: r.resolution, createdAt: r.createdAt.toISOString(), reporter: r.reporter.username, resolvedBy: r.resolvedBy?.username ?? null }))) };
});
