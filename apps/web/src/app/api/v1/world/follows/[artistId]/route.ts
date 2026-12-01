// SPDX-License-Identifier: AGPL-3.0-only
// Follow / unfollow an Audius artist. The name and avatar are fetched from Audius, not the client.
import { prisma } from "@openfy/database";
import { ApiError, route } from "@/server/http";
import { artist, youtubeArtist } from "@/server/services/world";

const providerOf = (req: { nextUrl: URL }) => (req.nextUrl.searchParams.get("provider") === "youtube" ? "youtube" : "audius");

const MAX = 500;

export const PUT = route<{ artistId: string }>({ auth: "required", scope: "library:write", limit: { name: "world-follow", max: 200, windowSec: 3600 } }, async ({ req, params, user }) => {
  const provider = providerOf(req);
  const { artist: a } = provider === "youtube" ? await youtubeArtist(params.artistId) : await artist(params.artistId);
  const where = { userId_provider_artistId: { userId: user.id, provider, artistId: a.id } };
  if (!(await prisma.worldFollow.findUnique({ where })) && (await prisma.worldFollow.count({ where: { userId: user.id } })) >= MAX) throw new ApiError(409, `You can follow up to ${MAX} artists.`, "limit");
  await prisma.worldFollow.upsert({ where, create: { userId: user.id, provider, artistId: a.id, name: a.name, avatarUrl: a.avatarUrl }, update: { name: a.name, avatarUrl: a.avatarUrl } });
  return { following: true };
});

export const DELETE = route<{ artistId: string }>({ auth: "required", scope: "library:write" }, async ({ req, params, user }) => {
  await prisma.worldFollow.deleteMany({ where: { userId: user.id, provider: providerOf(req), artistId: params.artistId } });
  return { following: false };
});
