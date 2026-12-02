// SPDX-License-Identifier: AGPL-3.0-only
// Recently played across sources: OpenFy catalog plays and world-catalog (YouTube Music, Audius)
// plays, newest first, one entry per song. Local files are tracked on the device, not here.
import { prisma } from "@openfy/database";
import { likedSet, toTrack, trackInclude } from "@/server/dto";
import { route } from "@/server/http";
import { worldRowToDTO } from "@/server/services/world";

export const GET = route({ auth: "required" }, async ({ req, user }) => {
  const limit = Math.min(50, Math.max(1, Number(req.nextUrl.searchParams.get("limit")) || 24));
  const [catalog, world] = await Promise.all([
    prisma.playEvent.findMany({ where: { userId: user.id }, orderBy: { playedAt: "desc" }, take: limit * 4, include: { track: { include: trackInclude } } }),
    prisma.worldPlay.findMany({ where: { userId: user.id }, orderBy: { playedAt: "desc" }, take: limit * 4, include: { worldTrack: true } }),
  ]);
  const liked = await likedSet(user.id, catalog.map((r) => r.trackId));
  const merged = [
    ...catalog.map((r) => ({ key: `catalog:${r.trackId}`, playedAt: r.playedAt, msPlayed: r.msPlayed, source: r.source, item: { kind: "catalog" as const, track: toTrack(r.track, liked) } })),
    ...world.map((r) => ({ key: `${r.worldTrack.provider}:${r.worldTrack.externalId}`, playedAt: r.playedAt, msPlayed: r.msPlayed, source: r.source, item: { kind: "world" as const, track: worldRowToDTO(r.worldTrack) } })),
  ].sort((a, b) => b.playedAt.getTime() - a.playedAt.getTime());
  const seen = new Set<string>();
  const items = [];
  for (const m of merged) {
    if (seen.has(m.key)) continue;
    seen.add(m.key);
    items.push({ playedAt: m.playedAt.toISOString(), msPlayed: m.msPlayed, context: m.source, ...m.item });
    if (items.length >= limit) break;
  }
  return { items };
});
