// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { badRequest, route } from "@/server/http";
import { loadPlaylistForView } from "@/server/services/playlists";

export const PUT = route<{ id: string }>({ auth: "required", scope: "library:write" }, async ({ params, user }) => {
  const p = await loadPlaylistForView(params.id, user.id);
  if (p.ownerId === user.id) throw badRequest("This is your own playlist");
  await prisma.savedPlaylist.upsert({ where: { userId_playlistId: { userId: user.id, playlistId: p.id } }, create: { userId: user.id, playlistId: p.id }, update: {} });
  return { saved: true };
});
export const DELETE = route<{ id: string }>({ auth: "required", scope: "library:write" }, async ({ params, user }) => {
  await prisma.savedPlaylist.deleteMany({ where: { userId: user.id, playlistId: params.id } });
  return { saved: false };
});
