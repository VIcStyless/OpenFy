// SPDX-License-Identifier: AGPL-3.0-only
// SoundCloud search through the official API: tracks (q, genre or tag), creators or playlists.
import { route, badRequest } from "@/server/http";
import { notConfigured, searchPlaylists, searchTracks, searchUsers, soundcloudConfigured } from "@/server/services/soundcloud";

export const GET = route({ auth: "required", limit: { name: "soundcloud-search", max: 120, windowSec: 3600 } }, async ({ req }) => {
  if (!soundcloudConfigured()) throw notConfigured();
  const p = req.nextUrl.searchParams;
  const q = p.get("q")?.trim() ?? "";
  const type = p.get("type") ?? "tracks";
  const genre = p.get("genre")?.trim().slice(0, 60) || undefined;
  const tag = p.get("tag")?.trim().slice(0, 60) || undefined;
  const cursor = p.get("cursor") ?? undefined;
  if (!cursor && !genre && !tag && (q.length < 2 || q.length > 120)) throw badRequest("Search for 2–120 characters");
  if (type === "users") return { users: await searchUsers(q) };
  if (type === "playlists") return { playlists: await searchPlaylists(q) };
  if (type !== "tracks") throw badRequest("type must be tracks, users or playlists");
  return searchTracks({ q: q || undefined, genres: genre, tags: tag, cursor });
});
