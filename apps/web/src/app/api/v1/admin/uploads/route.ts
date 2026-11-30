// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { route } from "@/server/http";

export const GET = route({ permission: "uploads:review" }, async ({ req }) => {
  const status = req.nextUrl.searchParams.get("status") as "PENDING" | "PUBLISHED" | "REJECTED" | null;
  const rows = await prisma.upload.findMany({
    where: status ? { status } : {},
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { user: { select: { username: true } }, track: { select: { id: true, title: true, license: true, licenseHolder: true, status: true, durationMs: true, artist: { select: { name: true } } } } },
  });
  return { items: rows.map((u) => ({ id: u.id, originalName: u.originalName, mime: u.mime, size: u.size, status: u.status, note: u.note, createdAt: u.createdAt.toISOString(), uploader: u.user.username, track: u.track })) };
});
