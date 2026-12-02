// SPDX-License-Identifier: AGPL-3.0-only
// The music assistant. GET: whether it's available and how many messages are left today.
// POST: one turn — streams newline-delimited JSON events (see packages/shared/src/assistant.ts).
import { prisma } from "@openfy/database";
import { assistantRequestSchema, type UserSettings } from "@openfy/shared";
import { env } from "@/server/env";
import { ApiError, body, route } from "@/server/http";
import { assistantAllowance, runAssistant } from "@/server/services/assistant";

export const GET = route({ auth: "optional" }, async ({ user }) => ({
  enabled: env.ai.enabled,
  perUserPerDay: env.ai.perUserPerDay,
  ...(user && env.ai.enabled ? await assistantAllowance(user.id) : {}),
}));

export const POST = route({ auth: "required", limit: { name: "assistant", max: 12, windowSec: 60 } }, async ({ req, user }) => {
  if (!env.ai.enabled) throw new ApiError(501, "The assistant isn't set up on this server.", "not_configured");
  const input = await body(req, assistantRequestSchema, 200_000);
  const left = await assistantAllowance(user.id);
  if (left.totalLeft <= 0) throw new ApiError(429, "The assistant has reached today's limit on this server. Try again tomorrow.", "daily_limit");
  if (left.userLeft <= 0) throw new ApiError(429, "You've used today's assistant messages. They come back tomorrow.", "daily_limit");
  const row = await prisma.user.findUnique({ where: { id: user.id }, select: { settings: true } });
  const audius = ((row?.settings ?? {}) as Partial<UserSettings>).audius ?? null;
  const stream = runAssistant({ userId: user.id, userSettingsAudius: audius, input, signal: req.signal });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
});
