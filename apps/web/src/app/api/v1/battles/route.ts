// SPDX-License-Identifier: AGPL-3.0-only
// Track battles. Each side is an OpenFy track or a world-catalog song ("audius:<id>" /
// "youtube:<id>"), verified with its provider before the battle is created.
import { prisma } from "@openfy/database";
import { battleCreateSchema, type AnyTrackDTO } from "@openfy/shared";
import { toTrack, trackInclude, userAvatar } from "@/server/dto";
import { badRequest, body, notFound, route } from "@/server/http";
import { upsertWorld, worldRowToDTO } from "@/server/services/world";

const WORLD_REF = /^(audius|youtube):([A-Za-z0-9_-]{1,32})$/;

export const GET = route({ auth: "optional" }, async ({ user }) => {
  const battles = await prisma.battle.findMany({
    where: { endsAt: { gte: new Date(Date.now() - 7 * 86_400_000) } },
    include: {
      trackA: { include: trackInclude }, trackB: { include: trackInclude }, worldTrackA: true, worldTrackB: true,
      createdBy: { select: { username: true, displayName: true, avatarHue: true } }, votes: { select: { choice: true, userId: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  const side = (t: Parameters<typeof toTrack>[0] | null, w: Parameters<typeof worldRowToDTO>[0] | null): AnyTrackDTO | null =>
    t ? { kind: "catalog", track: toTrack(t) } : w ? { kind: "world", track: worldRowToDTO(w) } : null;
  return {
    items: battles.flatMap((b) => {
      const a = side(b.trackA, b.worldTrackA);
      const bb = side(b.trackB, b.worldTrackB);
      if (!a || !bb) return [];
      return [{
        id: b.id, title: b.title, endsAt: b.endsAt.toISOString(), active: b.endsAt > new Date(),
        createdBy: { ...b.createdBy, avatarUrl: userAvatar(b.createdBy) }, a, b: bb,
        votesA: b.votes.filter((v) => v.choice === "A").length, votesB: b.votes.filter((v) => v.choice === "B").length,
        myVote: user ? (b.votes.find((v) => v.userId === user.id)?.choice ?? null) : null,
      }];
    }),
  };
});

async function resolveSide(ref: string): Promise<{ trackId?: string; worldTrackId?: string }> {
  const m = WORLD_REF.exec(ref);
  if (m) {
    const [id] = await upsertWorld([{ provider: m[1] as "audius" | "youtube", id: m[2]! }]);
    return { worldTrackId: id };
  }
  const t = await prisma.track.findFirst({ where: { id: ref, status: "PUBLISHED" }, select: { id: true } });
  if (!t) throw notFound("Track");
  return { trackId: t.id };
}

export const POST = route({ auth: "required", sessionOnly: true, limit: { name: "battle-create", max: 10, windowSec: 86400 } }, async ({ req, user }) => {
  const input = await body(req, battleCreateSchema);
  if (input.trackAId === input.trackBId) throw badRequest("Pick two different tracks");
  const [a, b] = await Promise.all([resolveSide(input.trackAId), resolveSide(input.trackBId)]);
  const battle = await prisma.battle.create({
    data: {
      title: input.title, trackAId: a.trackId, worldTrackAId: a.worldTrackId, trackBId: b.trackId, worldTrackBId: b.worldTrackId,
      createdById: user.id, endsAt: new Date(Date.now() + input.durationHours * 3600_000),
    },
  });
  return { battle: { id: battle.id } };
});
