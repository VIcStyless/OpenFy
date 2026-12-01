// SPDX-License-Identifier: AGPL-3.0-only
// Version history of a playlist (anyone who can edit it).
import { route } from "@/server/http";
import { listRevisions } from "@/server/services/playlist-history";
import { loadPlaylistForEdit } from "@/server/services/playlists";

export const GET = route<{ id: string }>({ auth: "required", scope: "read" }, async ({ params, user }) => {
  await loadPlaylistForEdit(params.id, user.id);
  return { items: await listRevisions(params.id) };
});
