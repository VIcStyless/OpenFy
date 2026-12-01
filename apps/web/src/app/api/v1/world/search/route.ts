// SPDX-License-Identifier: AGPL-3.0-only
// Searches the world catalog. Audius is always searched; YouTube only for signed-in users on
// servers with a YouTube Data API key (each search costs quota).
import { badRequest, route } from "@/server/http";
import { env } from "@/server/env";
import { search, youtubeSearch } from "@/server/services/world";

export const GET = route({ auth: "optional", scope: "read", limit: { name: "world-search", max: 300, windowSec: 3600 } }, async ({ req, user }) => {
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2 || q.length > 120) throw badRequest("Search for 2–120 characters");
  const wantYt = req.nextUrl.searchParams.get("youtube") === "1" && !!user && !!env.youtubeApiKey;
  const [audius, youtube] = await Promise.all([search(q), wantYt ? youtubeSearch(q).catch(() => []) : Promise.resolve(null)]);
  return { ...audius, youtube, youtubeAvailable: !!env.youtubeApiKey, youtubeNeedsSignIn: !!env.youtubeApiKey && !user };
});
