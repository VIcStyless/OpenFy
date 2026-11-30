// SPDX-License-Identifier: AGPL-3.0-only
import { randomInt } from "node:crypto";
import { prisma } from "@openfy/database";
import { roomCreateSchema } from "@openfy/shared";
import { userAvatar } from "@/server/dto";
import { body, route } from "@/server/http";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const GET = route({ auth: "optional" }, async ({ user }) => {
  const rooms = await prisma.room.findMany({
    where: { endedAt: null, OR: [{ isPublic: true }, ...(user ? [{ hostId: user.id }] : [])] },
    include: { host: { select: { username: true, displayName: true, avatarHue: true } } },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return { items: rooms.map((r) => ({ code: r.code, name: r.name, isPublic: r.isPublic, createdAt: r.createdAt.toISOString(), host: { ...r.host, avatarUrl: userAvatar(r.host) } })) };
});

export const POST = route({ auth: "required", sessionOnly: true, limit: { name: "room-create", max: 10, windowSec: 3600 } }, async ({ req, user }) => {
  const input = await body(req, roomCreateSchema);
  let code = "";
  for (let i = 0; i < 5; i++) {
    code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    if (!(await prisma.room.findUnique({ where: { code } }))) break;
  }
  const room = await prisma.room.create({ data: { code, name: input.name, isPublic: input.isPublic, hostId: user.id } });
  return { room: { code: room.code, name: room.name } };
});
