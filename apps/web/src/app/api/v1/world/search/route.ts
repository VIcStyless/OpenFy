// SPDX-License-Identifier: AGPL-3.0-only
// Searches the world catalog: YouTube songs (when the server has a key) and, when the listener has
// it on, Audius. YouTube allows ~100 searches a day per project, so new (uncached) ones are
// limited per person and per day.
import { badRequest, route } from "@/server/http";
import { rateLimit } from "@/server/ratelimit";
import { search, youtubeSearch, youtubeSearchAvailable } from "@/server/services/world";
import { env } from "@/server/env";
import { audiusFrom } from "@/server/services/sources";

export const GET = route({ auth: "optional", scope: "read", limit: { name: "world-search", max: 300, windowSec: 3600 } }, async ({ req, user, ip }) => {
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2 || q.length > 120) throw badRequest("Search for 2–120 characters");
  const wantYt = req.nextUrl.searchParams.get("youtube") !== "0" && !!env.youtubeApiKey;
  const allowNew = () => rateLimit(`yt-search:${user?.id ?? ip}`, user ? 30 : 10, 3600).ok;
  // `audius=1|0` follows the listener's sources (default: the server's). The search page fetches
  // Audius live while typing (`youtube=0`) and YouTube only once the query has settled (`audius=0`).
  const wantAudius = audiusFrom(req);
  const [audius, youtube] = await Promise.all([
    wantAudius ? search(q) : Promise.resolve({ tracks: [], artists: [], playlists: [] }),
    wantYt ? youtubeSearch(q, allowNew).catch(() => []) : Promise.resolve(null),
  ]);
  return { ...audius, youtube, youtubeAvailable: youtubeSearchAvailable() };
});
