// SPDX-License-Identifier: AGPL-3.0-only
// Records a listen of a world-catalog item so it counts toward stats and Wrapped.
import { prisma } from "@openfy/database";
import { worldPlaySchema } from "@openfy/shared";
import { body, route } from "@/server/http";
import { upsertWorld } from "@/server/services/world";

export const POST = route({ auth: "required", scope: "library:write", limit: { name: "world-plays", max: 600, windowSec: 3600 } }, async ({ req, user }) => {
  const input = await body(req, worldPlaySchema);
  if (input.msPlayed < 5000) return { ok: true, recorded: false };
  const [worldTrackId] = await upsertWorld([{ provider: input.provider, id: input.id }]);
  await prisma.worldPlay.create({ data: { userId: user.id, worldTrackId: worldTrackId!, msPlayed: input.msPlayed, completed: input.completed, skipped: input.skipped, source: input.source } });
  return { ok: true, recorded: true };
});
