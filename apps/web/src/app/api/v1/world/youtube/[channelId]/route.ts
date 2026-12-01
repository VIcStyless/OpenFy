// SPDX-License-Identifier: AGPL-3.0-only
// A YouTube channel shown as an artist: its music uploads (official Data API, cached 1 h).
import { route } from "@/server/http";
import { youtubeArtist } from "@/server/services/world";

export const GET = route<{ channelId: string }>({ scope: "read", limit: { name: "world", max: 600, windowSec: 3600 } }, async ({ params }) => youtubeArtist(params.channelId));
