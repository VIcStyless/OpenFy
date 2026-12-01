// SPDX-License-Identifier: AGPL-3.0-only
// YouTube search through the official Data API (only when YOUTUBE_API_KEY is set). Sign-in is
// required here; results come from the shared, budgeted world-catalog search.
import { route, badRequest } from "@/server/http";
import { youtubeSearch } from "@/server/services/world";

export const GET = route({ auth: "required", limit: { name: "external-search", max: 40, windowSec: 3600 } }, async ({ req }) => {
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2 || q.length > 120) throw badRequest("Search for 2–120 characters");
  const songs = await youtubeSearch(q);
  return { items: songs.map((t) => ({ id: null, provider: "youtube" as const, externalId: t.id, url: `https://www.youtube.com/watch?v=${t.id}`, title: t.title, author: t.artist, thumbnailUrl: t.artworkUrl })) };
});
