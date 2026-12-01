// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { playlistAddTracksSchema, playlistReorderSchema } from "@openfy/shared";
import { badRequest, body, notFound, route } from "@/server/http";
import { withRevision } from "@/server/services/playlist-history";
import { appendTracks, loadPlaylistForEdit, moveEntry } from "@/server/services/playlists";

export const POST = route<{ id: string }>({ auth: "required", scope: "playlists:write", limit: { name: "playlist-add", max: 300, windowSec: 3600 } }, async ({ req, params, user }) => {
  const p = await loadPlaylistForEdit(params.id, user.id);
  if (p.smartRules) throw badRequest("Smart playlists are generated from rules; edit the rules instead");
  const { trackIds, world } = await body(req, playlistAddTracksSchema);
  if ((await prisma.playlistTrack.count({ where: { playlistId: p.id } })) + trackIds.length + world.length > 5000) throw badRequest("Playlists are limited to 5000 tracks");
  const added = await withRevision(p.id, user.id, (n: number) => (n ? `Added ${n} song${n === 1 ? "" : "s"}` : null), () => appendTracks(p.id, trackIds, user.id, world));
  return { added };
});

export const PATCH = route<{ id: string }>({ auth: "required", scope: "playlists:write" }, async ({ req, params, user }) => {
  await loadPlaylistForEdit(params.id, user.id);
  const { entryId, toIndex } = await body(req, playlistReorderSchema);
  await withRevision(params.id, user.id, `Moved “${await entryLabel(entryId)}”`, () => moveEntry(params.id, entryId, toIndex));
  return { ok: true };
});

export const DELETE = route<{ id: string }>({ auth: "required", scope: "playlists:write" }, async ({ req, params, user }) => {
  await loadPlaylistForEdit(params.id, user.id);
  const entryId = req.nextUrl.searchParams.get("entryId");
  if (!entryId) throw badRequest("entryId is required");
  const label = await entryLabel(entryId);
  const count = await withRevision(params.id, user.id, (n: number) => (n ? `Removed “${label}”` : null), async () =>
    (await prisma.playlistTrack.deleteMany({ where: { id: entryId, playlistId: params.id } })).count);
  if (!count) throw notFound("Playlist entry");
  await prisma.playlist.update({ where: { id: params.id }, data: { updatedAt: new Date() } });
  return { ok: true };
});

async function entryLabel(entryId: string) {
  const e = await prisma.playlistTrack.findUnique({ where: { id: entryId }, select: { track: { select: { title: true } }, worldTrack: { select: { title: true } } } });
  return (e?.track?.title ?? e?.worldTrack?.title ?? "a song").slice(0, 80);
}
