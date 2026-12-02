// SPDX-License-Identifier: AGPL-3.0-only
// World catalog home: YouTube Music's chart for the visitor's country and a few other countries'
// charts (when the server has a YouTube key), plus Audius charts, playlists and artists when
// Audius is on for this listener (`audius=1`). Public and cached.
import { route } from "@/server/http";
import { audiusFrom } from "@/server/services/sources";
import { CHART_REGIONS, home, youtubeChart } from "@/server/services/world";

const NO_AUDIUS = { trending: [], underground: [], playlists: [], artists: [] };

export const GET = route({ scope: "read", limit: { name: "world", max: 600, windowSec: 3600 } }, async ({ req }) => {
  const region = (req.nextUrl.searchParams.get("region") ?? "").toUpperCase();
  const audius = audiusFrom(req);
  const others = CHART_REGIONS.filter((r) => r !== region).slice(0, 5);
  const [h, yt, charts] = await Promise.all([
    audius ? home() : Promise.resolve(NO_AUDIUS),
    youtubeChart(region),
    Promise.all(others.map(async (r) => ({ region: r, tracks: (await youtubeChart(r).catch(() => null)) ?? [] }))),
  ]);
  return { ...h, youtubeChart: yt, charts: charts.filter((c) => c.tracks.length > 0), audius };
});
