// SPDX-License-Identifier: AGPL-3.0-only
// Which external-source features this server offers. `audius`: "optional" (off unless the listener
// turns it on), "on" (on unless they turn it off), "off" (not offered) or "only" (no YouTube key:
// Audius is the world catalog).
import { env } from "@/server/env";
import { route } from "@/server/http";
import { youtubeSearchesLeft } from "@/server/services/world";

export const GET = route({}, async () => ({
  providers: ["youtube", "soundcloud", "audius"],
  youtube: !!env.youtubeApiKey,
  youtubeSearch: !!env.youtubeApiKey,
  youtubeSearchesLeft: youtubeSearchesLeft(),
  audius: env.audiusMode === "off" ? "off" : !env.youtubeApiKey ? "only" : env.audiusMode,
}));
