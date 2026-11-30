// SPDX-License-Identifier: AGPL-3.0-only
import { route } from "@/server/http";
import { wrapped } from "@/server/services/stats";

export const GET = route({ auth: "required" }, async ({ req, user }) => {
  const p = req.nextUrl.searchParams.get("period");
  const period = p === "week" || p === "year" ? p : "month";
  const tz = Number(req.nextUrl.searchParams.get("tz")) || 0;
  return { wrapped: await wrapped(user.id, period, tz) };
});
