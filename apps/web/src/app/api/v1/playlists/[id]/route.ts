// SPDX-License-Identifier: AGPL-3.0-only
import { prisma, Prisma } from "@openfy/database";
import { playlistUpdateSchema } from "@openfy/shared";
import { body, route } from "@/server/http";
import { loadPlaylistForEdit, playlistDetail } from "@/server/services/playlists";

export const GET = route<{ id: string }>({ auth: "optional" }, async ({ params, user }) => ({ playlist: await playlistDetail(params.id, user?.id ?? null) }));

export const PATCH = route<{ id: string }>({ auth: "required", scope: "playlists:write" }, async ({ req, params, user }) => {
  await loadPlaylistForEdit(params.id, user.id, { metadata: true });
  const input = await body(req, playlistUpdateSchema);
  const { smartRules, ...rest } = input;
  await prisma.playlist.update({
    where: { id: params.id },
    data: { ...rest, ...(smartRules !== undefined ? { smartRules: smartRules === null ? Prisma.DbNull : smartRules } : {}) },
  });
  return { playlist: await playlistDetail(params.id, user.id) };
});

export const DELETE = route<{ id: string }>({ auth: "required", scope: "playlists:write" }, async ({ params, user }) => {
  await loadPlaylistForEdit(params.id, user.id, { metadata: true });
  await prisma.playlist.delete({ where: { id: params.id } });
  return { ok: true };
});
