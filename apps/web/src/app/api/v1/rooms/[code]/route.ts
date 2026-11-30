// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { forbidden, notFound, route } from "@/server/http";

export const GET = route<{ code: string }>({ auth: "optional" }, async ({ params }) => {
  const r = await prisma.room.findUnique({ where: { code: params.code.toUpperCase() }, include: { host: { select: { username: true, displayName: true } } } });
  if (!r || r.endedAt) throw notFound("Room");
  return { room: { code: r.code, name: r.name, isPublic: r.isPublic, host: r.host, hostId: r.hostId } };
});

/** Host closes the room. */
export const DELETE = route<{ code: string }>({ auth: "required", sessionOnly: true }, async ({ params, user }) => {
  const r = await prisma.room.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!r) throw notFound("Room");
  if (r.hostId !== user.id) throw forbidden("Only the host can close the room");
  await prisma.room.update({ where: { id: r.id }, data: { endedAt: new Date() } });
  return { ok: true };
});
