// SPDX-License-Identifier: AGPL-3.0-only
// The user's saved YouTube / SoundCloud items (metadata only).
import { prisma } from "@openfy/database";
import { z } from "zod";
import { ApiError, body, route } from "@/server/http";
import { resolveExternal, toExternal } from "@/server/services/external";

const MAX_SAVED = 1000;

export const GET = route({ auth: "required" }, async ({ user }) => {
  const rows = await prisma.externalTrack.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: MAX_SAVED });
  return { items: rows.map(toExternal) };
});

const Input = z.object({ url: z.string().trim().min(8).max(500) });

export const POST = route({ auth: "required", scope: "library:write", limit: { name: "external-save", max: 120, windowSec: 3600 } }, async ({ req, user }) => {
  const { url } = await body(req, Input);
  // Metadata is re-resolved on the server: the client can't store arbitrary titles or URLs.
  const item = await resolveExternal(url);
  const existing = await prisma.externalTrack.findUnique({ where: { userId_provider_externalId: { userId: user.id, provider: item.provider, externalId: item.externalId } } });
  if (existing) return { item: toExternal(existing) };
  if ((await prisma.externalTrack.count({ where: { userId: user.id } })) >= MAX_SAVED) throw new ApiError(409, `You can save up to ${MAX_SAVED} items.`, "limit");
  const row = await prisma.externalTrack.create({
    data: { userId: user.id, provider: item.provider, externalId: item.externalId, url: item.url, title: item.title, author: item.author, thumbnailUrl: item.thumbnailUrl },
  });
  return { item: toExternal(row) };
});
