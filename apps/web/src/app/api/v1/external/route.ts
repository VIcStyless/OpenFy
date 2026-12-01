// SPDX-License-Identifier: AGPL-3.0-only
// Which external-source features this server offers.
import { env } from "@/server/env";
import { route } from "@/server/http";

export const GET = route({}, async () => ({ providers: ["youtube", "soundcloud", "audius"], youtubeSearch: !!env.youtubeApiKey }));
