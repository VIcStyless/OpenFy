// SPDX-License-Identifier: AGPL-3.0-only
// Restore a version of a playlist (owner only: it replaces every entry).
import { badRequest, route } from "@/server/http";
import { restoreRevision } from "@/server/services/playlist-history";
import { loadPlaylistForEdit, playlistDetail } from "@/server/services/playlists";

export const POST = route<{ id: string; revisionId: string }>({ auth: "required", scope: "playlists:write", limit: { name: "playlist-restore", max: 30, windowSec: 3600 } }, async ({ params, user }) => {
  const p = await loadPlaylistForEdit(params.id, user.id, { metadata: true });
  if (p.smartRules) throw badRequest("Smart playlists are generated from rules and have no versions");
  const result = await restoreRevision(params.id, params.revisionId, user.id);
  return { ...result, playlist: await playlistDetail(params.id, user.id) };
});
