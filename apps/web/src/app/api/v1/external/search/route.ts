// SPDX-License-Identifier: AGPL-3.0-only
// YouTube search through the official Data API (only when YOUTUBE_API_KEY is set). Sign-in is
// required so anonymous traffic can't burn the server's daily API quota.
import { route, badRequest } from "@/server/http";
import { searchYouTube } from "@/server/services/external";

export const GET = route({ auth: "required", limit: { name: "external-search", max: 40, windowSec: 3600 } }, async ({ req }) => {
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2 || q.length > 120) throw badRequest("Search for 2–120 characters");
  return { items: await searchYouTube(q) };
});
