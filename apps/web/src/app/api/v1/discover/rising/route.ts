// SPDX-License-Identifier: AGPL-3.0-only
// Rising independent artists (the people behind Audius's underground chart), when Audius is on.
import { route } from "@/server/http";
import { audiusFrom } from "@/server/services/sources";
import { risingArtists } from "@/server/services/world";

export const GET = route({ auth: "optional", limit: { name: "discover", max: 240, windowSec: 3600 } }, async ({ req }) => {
  if (!audiusFrom(req)) return { artists: [] };
  return { artists: await risingArtists().catch(() => []) };
});
