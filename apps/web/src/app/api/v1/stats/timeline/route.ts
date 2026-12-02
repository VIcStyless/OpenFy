// SPDX-License-Identifier: AGPL-3.0-only
// Your listening, month by month (last 12 months by default): minutes, top artist and song, and
// the artists you discovered — from your OpenFy, YouTube Music and Audius plays.
import { route } from "@/server/http";
import { timeline } from "@/server/services/stats";

export const GET = route({ auth: "required", limit: { name: "stats-timeline", max: 120, windowSec: 3600 } }, async ({ req, user }) => {
  const months = Math.min(24, Math.max(1, Number(req.nextUrl.searchParams.get("months")) || 12));
  const tz = Math.max(-900, Math.min(900, Number(req.nextUrl.searchParams.get("tz")) || 0));
  return { months: await timeline(user.id, months, tz) };
});
