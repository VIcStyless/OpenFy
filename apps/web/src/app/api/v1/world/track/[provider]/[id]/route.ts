// SPDX-License-Identifier: AGPL-3.0-only
// One world-catalog song, verified with its provider (used by Rooms, Battles and the player).
import { notFound, route } from "@/server/http";
import { verifyWorld } from "@/server/services/world";

export const GET = route<{ provider: string; id: string }>({ scope: "read", limit: { name: "world", max: 600, windowSec: 3600 } }, async ({ params }) => {
  if (params.provider !== "audius" && params.provider !== "youtube") throw notFound("Song");
  return { track: await verifyWorld(params.provider, params.id) };
});
