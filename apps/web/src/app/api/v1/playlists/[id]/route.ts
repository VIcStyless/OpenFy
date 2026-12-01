// SPDX-License-Identifier: AGPL-3.0-only
import { prisma, Prisma } from "@openfy/database";
import { playlistUpdateSchema } from "@openfy/shared";
import { body, route } from "@/server/http";
import { withRevision } from "@/server/services/playlist-history";
import { loadPlaylistForEdit, playlistDetail } from "@/server/services/playlists";

export const GET = route<{ id: string }>({ auth: "optional" }, async ({ params, user }) => ({ playlist: await playlistDetail(params.id, user?.id ?? null) }));

export const PATCH = route<{ id: string }>({ auth: "required", scope: "playlists:write" }, async ({ req, params, user }) => {
  const before = await loadPlaylistForEdit(params.id, user.id, { metadata: true });
  const input = await body(req, playlistUpdateSchema);
  const { smartRules, ...rest } = input;
  const update = () => prisma.playlist.update({
    where: { id: params.id },
    data: { ...rest, ...(smartRules !== undefined ? { smartRules: smartRules === null ? Prisma.DbNull : smartRules } : {}) },
  });
  // Title and description changes are versioned; visibility and folder are just settings.
  const renamed = input.title !== undefined && input.title !== before.title;
  const described = input.description !== undefined && input.description !== before.description;
  if (renamed || described) await withRevision(params.id, user.id, renamed ? `Renamed to “${input.title}”` : "Edited the description", update);
  else await update();
  return { playlist: await playlistDetail(params.id, user.id) };
});

export const DELETE = route<{ id: string }>({ auth: "required", scope: "playlists:write" }, async ({ params, user }) => {
  await loadPlaylistForEdit(params.id, user.id, { metadata: true });
  await prisma.playlist.delete({ where: { id: params.id } });
  return { ok: true };
});
