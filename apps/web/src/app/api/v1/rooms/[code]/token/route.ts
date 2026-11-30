// SPDX-License-Identifier: AGPL-3.0-only
// Issues a 2-hour signed token the realtime server accepts for this room.
import { prisma } from "@openfy/database";
import { signRoomToken } from "@openfy/shared/room-token";
import { env } from "@/server/env";
import { ApiError, notFound, route } from "@/server/http";

export const POST = route<{ code: string }>({ auth: "required", sessionOnly: true, limit: { name: "room-token", max: 60, windowSec: 600 } }, async ({ params, user }) => {
  const r = await prisma.room.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!r || r.endedAt) throw notFound("Room");
  if (!env.realtimeSecret || env.realtimeSecret === "change-me") throw new ApiError(503, "Realtime is not configured on this server (REALTIME_SECRET).", "realtime_unconfigured");
  const token = signRoomToken({ code: r.code, roomName: r.name, hostId: r.hostId, userId: user.id, username: user.username, displayName: user.displayName, exp: Date.now() + 2 * 3600_000 }, env.realtimeSecret);
  return { token, url: process.env.NEXT_PUBLIC_REALTIME_URL ?? "http://localhost:4001" };
});
