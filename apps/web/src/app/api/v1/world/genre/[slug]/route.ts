// SPDX-License-Identifier: AGPL-3.0-only
import { genreFromSlug } from "@openfy/shared";
import { notFound, route } from "@/server/http";
import { trending, type TrendingTime } from "@/server/services/world";

const TIMES = new Set<TrendingTime>(["week", "month", "allTime"]);

export const GET = route<{ slug: string }>({ scope: "read", limit: { name: "world", max: 600, windowSec: 3600 } }, async ({ req, params }) => {
  // "all" = the overall chart.
  const genre = params.slug === "all" ? null : genreFromSlug(params.slug);
  if (params.slug !== "all" && !genre) throw notFound("Genre");
  const t = req.nextUrl.searchParams.get("time") as TrendingTime;
  const time = TIMES.has(t) ? t : "week";
  return { genre, time, tracks: await trending(genre, time) };
});
