// SPDX-License-Identifier: AGPL-3.0-only
import { tracksByIds } from "@/server/dto";
import { route } from "@/server/http";
import { discover } from "@/server/services/recs";

export const GET = route({ auth: "optional" }, async ({ req, user }) => {
  const limit = Math.min(50, Number(req.nextUrl.searchParams.get("limit")) || 30);
  const recs = await discover(user?.id ?? null, limit);
  const tracks = await tracksByIds(recs.map((r) => r.trackId), user?.id);
  const reasons = new Map(recs.map((r) => [r.trackId, r]));
  return { items: tracks.map((t) => ({ track: t, score: reasons.get(t.id)?.score ?? 0, reasons: reasons.get(t.id)?.reasons ?? [] })) };
});
