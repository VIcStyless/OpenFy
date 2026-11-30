// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { z } from "zod";
import { ApiError, body, notFound, route } from "@/server/http";

export const POST = route<{ id: string }>({ auth: "required", sessionOnly: true, limit: { name: "vote", max: 120, windowSec: 3600 } }, async ({ req, params, user }) => {
  const { choice } = await body(req, z.object({ choice: z.enum(["A", "B"]) }));
  const b = await prisma.battle.findUnique({ where: { id: params.id } });
  if (!b) throw notFound("Battle");
  if (b.endsAt < new Date()) throw new ApiError(409, "This battle has ended", "ended");
  await prisma.battleVote.upsert({ where: { battleId_userId: { battleId: b.id, userId: user.id } }, create: { battleId: b.id, userId: user.id, choice }, update: { choice } });
  const [a, bb] = await Promise.all([prisma.battleVote.count({ where: { battleId: b.id, choice: "A" } }), prisma.battleVote.count({ where: { battleId: b.id, choice: "B" } })]);
  return { votesA: a, votesB: bb, myVote: choice };
});
