// SPDX-License-Identifier: AGPL-3.0-only
// Vibe: describe a moment in words (EN/ES) → OpenFy catalog tracks and world-catalog songs.
import { env } from "@/server/env";
import { tracksByIds } from "@/server/dto";
import { route } from "@/server/http";
import { rateLimit } from "@/server/ratelimit";
import { vibe, vibeWorld } from "@/server/services/recs";
import { audiusFrom } from "@/server/services/sources";

export const GET = route({ auth: "optional", limit: { name: "vibe", max: 60, windowSec: 60 } }, async ({ req, user, ip }) => {
  const text = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 300);
  const allowYt = () => !!env.youtubeApiKey && rateLimit(`yt-search:${user?.id ?? ip}`, user ? 30 : 10, 3600).ok;
  const [{ vibe: v, ranked }, world] = await Promise.all([
    vibe(text, 25),
    req.nextUrl.searchParams.get("world") === "0" ? Promise.resolve(null) : vibeWorld(text, allowYt, 30, { audius: audiusFrom(req) }),
  ]);
  return { vibe: v, tracks: await tracksByIds(ranked.map((r) => r.trackId), user?.id), world: world?.tracks ?? [] };
});
