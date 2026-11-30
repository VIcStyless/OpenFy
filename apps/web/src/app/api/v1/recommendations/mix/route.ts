// SPDX-License-Identifier: AGPL-3.0-only
import { mixSchema } from "@openfy/shared";
import { tracksByIds } from "@/server/dto";
import { body, route } from "@/server/http";
import { mix } from "@/server/services/recs";

export const POST = route({ auth: "optional", scope: "read", limit: { name: "mix", max: 30, windowSec: 60 } }, async ({ req, user }) => {
  const input = await body(req, mixSchema);
  const res = await mix(input.trackIds, input.curve);
  return { ...res, tracks: await tracksByIds(res.order, user?.id) };
});
