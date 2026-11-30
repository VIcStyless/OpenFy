// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { route } from "@/server/http";
import { storage } from "@/server/storage";
import { tracksByIds } from "@/server/dto";
import { trending } from "@/server/services/recs";

const DAY = 86_400_000;

export const GET = route({ permission: "system:read" }, async () => {
  const now = Date.now();
  const t0 = performance.now();
  const [users, tracks, artists, albums, playlists, plays24, plays7, signups7, openReports, pendingUploads, errors24, activeRooms, dau] = await Promise.all([
    prisma.user.count(), prisma.track.count(), prisma.artist.count(), prisma.album.count(), prisma.playlist.count(),
    prisma.playEvent.count({ where: { playedAt: { gte: new Date(now - DAY) } } }),
    prisma.playEvent.count({ where: { playedAt: { gte: new Date(now - 7 * DAY) } } }),
    prisma.user.count({ where: { createdAt: { gte: new Date(now - 7 * DAY) } } }),
    prisma.report.count({ where: { status: "OPEN" } }),
    prisma.upload.count({ where: { status: "PENDING" } }),
    prisma.errorLog.count({ where: { createdAt: { gte: new Date(now - DAY) } } }),
    prisma.room.count({ where: { endedAt: null } }),
    prisma.playEvent.findMany({ where: { playedAt: { gte: new Date(now - DAY) } }, distinct: ["userId"], select: { userId: true } }),
  ]);
  const dbLatencyMs = Math.round(performance.now() - t0);
  const series = await prisma.$queryRaw<{ day: Date; plays: bigint; listeners: bigint }[]>`
    SELECT date_trunc('day', "playedAt") AS day, count(*) AS plays, count(DISTINCT "userId") AS listeners
    FROM "PlayEvent" WHERE "playedAt" >= ${new Date(now - 30 * DAY)} GROUP BY 1 ORDER BY 1`;
  const top = await trending(5);
  const mem = process.memoryUsage();
  return {
    counts: { users, tracks, artists, albums, playlists, plays24, plays7, signups7, openReports, pendingUploads, errors24, activeRooms, dau: dau.length },
    series: series.map((s) => ({ day: s.day.toISOString().slice(0, 10), plays: Number(s.plays), listeners: Number(s.listeners) })),
    topTracks: (await tracksByIds(top.map((t) => t.trackId))).map((t) => ({ ...t, weekPlays: top.find((x) => x.trackId === t.id)?.plays ?? 0 })),
    system: { node: process.version, uptimeSec: Math.round(process.uptime()), rssMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576), dbLatencyMs, storageDriver: storage().name },
  };
});
