// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { hashString, playlistCreateSchema } from "@openfy/shared";
import { playlistInclude, toPlaylist } from "@/server/dto";
import { body, route } from "@/server/http";
import { appendTracks, copyEntries } from "@/server/services/playlists";

export const GET = route({ auth: "required" }, async ({ user }) => {
  const rows = await prisma.playlist.findMany({ where: { ownerId: user.id }, include: playlistInclude, orderBy: { updatedAt: "desc" } });
  return { items: rows.map((p) => toPlaylist(p, user.id)) };
});

export const POST = route({ auth: "required", scope: "playlists:write", limit: { name: "playlist-create", max: 60, windowSec: 3600 } }, async ({ req, user }) => {
  const input = await body(req, playlistCreateSchema);
  const p = await prisma.playlist.create({
    data: {
      ownerId: user.id, title: input.title, description: input.description, isPublic: input.isPublic, isCollaborative: input.isCollaborative,
      hue: hashString(input.title + Date.now()) % 360, smartRules: input.smartRules ?? undefined,
    },
  });
  if (!input.smartRules && input.copyFrom) {
    try {
      await copyEntries(input.copyFrom, p.id, user.id);
    } catch (e) {
      await prisma.playlist.delete({ where: { id: p.id } });
      throw e;
    }
  } else if (!input.smartRules && input.trackIds.length) await appendTracks(p.id, input.trackIds, user.id);
  const full = await prisma.playlist.findUniqueOrThrow({ where: { id: p.id }, include: playlistInclude });
  return { playlist: toPlaylist(full, user.id) };
});
