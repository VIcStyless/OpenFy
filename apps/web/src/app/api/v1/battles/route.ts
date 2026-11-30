// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { battleCreateSchema } from "@openfy/shared";
import { toTrack, trackInclude, userAvatar } from "@/server/dto";
import { badRequest, body, notFound, route } from "@/server/http";

export const GET = route({ auth: "optional" }, async ({ user }) => {
  const battles = await prisma.battle.findMany({
    where: { endsAt: { gte: new Date(Date.now() - 7 * 86_400_000) } },
    include: { trackA: { include: trackInclude }, trackB: { include: trackInclude }, createdBy: { select: { username: true, displayName: true, avatarHue: true } }, votes: { select: { choice: true, userId: true } } },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return {
    items: battles.map((b) => ({
      id: b.id, title: b.title, endsAt: b.endsAt.toISOString(), active: b.endsAt > new Date(),
      createdBy: { ...b.createdBy, avatarUrl: userAvatar(b.createdBy) },
      a: toTrack(b.trackA), b: toTrack(b.trackB),
      votesA: b.votes.filter((v) => v.choice === "A").length, votesB: b.votes.filter((v) => v.choice === "B").length,
      myVote: user ? (b.votes.find((v) => v.userId === user.id)?.choice ?? null) : null,
    })),
  };
});

export const POST = route({ auth: "required", sessionOnly: true, limit: { name: "battle-create", max: 10, windowSec: 86400 } }, async ({ req, user }) => {
  const input = await body(req, battleCreateSchema);
  if (input.trackAId === input.trackBId) throw badRequest("Pick two different tracks");
  const n = await prisma.track.count({ where: { id: { in: [input.trackAId, input.trackBId] }, status: "PUBLISHED" } });
  if (n !== 2) throw notFound("Track");
  const b = await prisma.battle.create({ data: { title: input.title, trackAId: input.trackAId, trackBId: input.trackBId, createdById: user.id, endsAt: new Date(Date.now() + input.durationHours * 3600_000) } });
  return { battle: { id: b.id } };
});
