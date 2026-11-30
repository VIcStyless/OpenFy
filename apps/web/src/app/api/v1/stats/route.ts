// SPDX-License-Identifier: AGPL-3.0-only
import { route } from "@/server/http";
import { userStats } from "@/server/services/stats";

export const GET = route({ auth: "required" }, async ({ req, user }) => {
  const d = req.nextUrl.searchParams.get("days");
  const days = d === "all" ? null : Math.min(3650, Math.max(1, Number(d) || 30));
  const tz = Number(req.nextUrl.searchParams.get("tz")) || 0;
  return { stats: await userStats(user.id, days, tz) };
});
