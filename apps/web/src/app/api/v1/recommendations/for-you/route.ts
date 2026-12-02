// SPDX-License-Identifier: AGPL-3.0-only
// Personal picks from the world catalog with reasons: Daily Mix, new artists, "because you listen to".
import { route } from "@/server/http";
import { forYou } from "@/server/services/foryou";
import { audiusFrom } from "@/server/services/sources";

export const GET = route({ auth: "required", limit: { name: "for-you", max: 120, windowSec: 3600 } }, async ({ req, user }) => {
  const region = (req.nextUrl.searchParams.get("region") ?? "").toUpperCase();
  return forYou(user.id, /^[A-Z]{2}$/.test(region) ? region : "US", { audius: audiusFrom(req) });
});
