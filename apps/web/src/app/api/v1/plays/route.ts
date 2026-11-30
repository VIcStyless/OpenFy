// SPDX-License-Identifier: AGPL-3.0-only
// Records a listen. Respects "private session" (nothing stored).
import { prisma } from "@openfy/database";
import { playEventSchema, type UserSettings } from "@openfy/shared";
import { body, notFound, route } from "@/server/http";

export const POST = route({ auth: "required", scope: "playback:write", limit: { name: "plays", max: 240, windowSec: 3600 } }, async ({ req, user }) => {
  const input = await body(req, playEventSchema);
  const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { settings: true } });
  if ((u.settings as Partial<UserSettings>).privateSession) return { recorded: false, reason: "private_session" };
  const track = await prisma.track.findFirst({ where: { id: input.trackId, status: "PUBLISHED" }, select: { id: true, durationMs: true } });
  if (!track) throw notFound("Track");
  const msPlayed = Math.min(input.msPlayed, track.durationMs * 4); // clamp absurd values (loops are allowed)
  if (msPlayed < 5_000) return { recorded: false, reason: "too_short" };
  await prisma.$transaction([
    prisma.playEvent.create({ data: { userId: user.id, trackId: track.id, msPlayed, completed: input.completed, skipped: input.skipped, source: input.source } }),
    prisma.track.update({ where: { id: track.id }, data: { playCount: { increment: msPlayed >= 30_000 || input.completed ? 1 : 0 } } }),
  ]);
  return { recorded: true };
});
