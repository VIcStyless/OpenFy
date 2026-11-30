// SPDX-License-Identifier: AGPL-3.0-only
import { tracksByIds } from "@/server/dto";
import { route } from "@/server/http";
import { vibe } from "@/server/services/recs";

export const GET = route({ auth: "optional", limit: { name: "vibe", max: 60, windowSec: 60 } }, async ({ req, user }) => {
  const text = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 300);
  const { vibe: v, ranked } = await vibe(text, 25);
  return { vibe: v, tracks: await tracksByIds(ranked.map((r) => r.trackId), user?.id) };
});
