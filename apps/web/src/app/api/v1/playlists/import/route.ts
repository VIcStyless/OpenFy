// SPDX-License-Identifier: AGPL-3.0-only
// Import a playlist from an OpenFy JSON export, M3U/M3U8, CSV or plain text.
import { playlistImportSchema } from "@openfy/shared";
import { env } from "@/server/env";
import { body, route } from "@/server/http";
import { rateLimit } from "@/server/ratelimit";
import { importPlaylist } from "@/server/services/playlist-import";
import { audiusFrom } from "@/server/services/sources";

export const POST = route({ auth: "required", scope: "playlists:write", limit: { name: "playlist-import", max: 10, windowSec: 3600 } }, async ({ req, user }) => {
  const input = await body(req, playlistImportSchema);
  const allowYt = () => !!env.youtubeApiKey && rateLimit(`yt-search:${user.id}`, 30, 3600).ok;
  return importPlaylist(user.id, input.content, input.title, allowYt, { audius: audiusFrom(req) });
});
