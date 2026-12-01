// SPDX-License-Identifier: AGPL-3.0-only
// Searches the world catalog: YouTube songs (when the server has a key) and Audius.
// YouTube searches cost quota, so new (uncached) ones are limited per person and per day.
import { badRequest, route } from "@/server/http";
import { rateLimit } from "@/server/ratelimit";
import { search, youtubeSearch, youtubeSearchAvailable } from "@/server/services/world";
import { env } from "@/server/env";

export const GET = route({ auth: "optional", scope: "read", limit: { name: "world-search", max: 300, windowSec: 3600 } }, async ({ req, user, ip }) => {
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2 || q.length > 120) throw badRequest("Search for 2–120 characters");
  const wantYt = req.nextUrl.searchParams.get("youtube") !== "0" && !!env.youtubeApiKey;
  const allowNew = () => rateLimit(`yt-search:${user?.id ?? ip}`, user ? 30 : 10, 3600).ok;
  // `audius=0` asks for YouTube only (the search page fetches Audius live while typing and
  // YouTube — 100 quota units per search — only once the query has settled).
  const wantAudius = req.nextUrl.searchParams.get("audius") !== "0";
  const [audius, youtube] = await Promise.all([
    wantAudius ? search(q) : Promise.resolve({ tracks: [], artists: [], playlists: [] }),
    wantYt ? youtubeSearch(q, allowNew).catch(() => []) : Promise.resolve(null),
  ]);
  return { ...audius, youtube, youtubeAvailable: youtubeSearchAvailable() };
});
