// SPDX-License-Identifier: AGPL-3.0-only
// One genre: YouTube Music's popular recent songs (`source=youtube`, see youtubeGenre) or the
// Audius chart for the genre (or "all") by week, month or all time.
import { genreFromSlug } from "@openfy/shared";
import { env } from "@/server/env";
import { notFound, route } from "@/server/http";
import { trending, youtubeGenre, type TrendingTime } from "@/server/services/world";

const TIMES = new Set<TrendingTime>(["week", "month", "allTime"]);

export const GET = route<{ slug: string }>({ scope: "read", limit: { name: "world", max: 600, windowSec: 3600 } }, async ({ req, params }) => {
  if (req.nextUrl.searchParams.get("source") === "youtube") {
    const r = await youtubeGenre(params.slug);
    return { source: "youtube", genre: r.genre.name, tracks: r.tracks, limited: r.limited };
  }
  if (env.audiusMode === "off" && env.youtubeApiKey) throw notFound("Genre");
  // "all" = the overall chart.
  const genre = params.slug === "all" ? null : genreFromSlug(params.slug);
  if (params.slug !== "all" && !genre) throw notFound("Genre");
  const t = req.nextUrl.searchParams.get("time") as TrendingTime;
  const time = TIMES.has(t) ? t : "week";
  return { source: "audius", genre, time, tracks: await trending(genre, time) };
});
