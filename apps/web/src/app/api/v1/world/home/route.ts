// SPDX-License-Identifier: AGPL-3.0-only
// World catalog home: Audius charts, playlists and artists, plus YouTube music charts when the
// server has a YouTube Data API key. Public and cached.
import { route } from "@/server/http";
import { home, youtubeChart } from "@/server/services/world";

export const GET = route({ scope: "read", limit: { name: "world", max: 600, windowSec: 3600 } }, async ({ req }) => {
  const region = (req.nextUrl.searchParams.get("region") ?? "").toUpperCase();
  const [h, yt] = await Promise.all([home(), youtubeChart(region)]);
  return { ...h, youtubeChart: yt };
});
