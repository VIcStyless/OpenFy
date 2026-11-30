// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { artistUpsertSchema, slugify } from "@openfy/shared";
import { artistImage } from "@/server/dto";
import { body, forbidden, route } from "@/server/http";
import { audit } from "@/server/log";
import { can } from "@openfy/shared";

export const GET = route({ auth: "required" }, async ({ user }) => {
  const staff = can(user.role, "catalog:write") || can(user.role, "uploads:review");
  if (!staff && !can(user.role, "uploads:create")) throw forbidden();
  const rows = await prisma.artist.findMany({
    where: staff ? {} : { userId: user.id },
    orderBy: { name: "asc" },
    include: { _count: { select: { tracks: true, albums: true, followers: true } }, user: { select: { username: true } } },
  });
  return { items: rows.map((a) => ({ id: a.id, name: a.name, slug: a.slug, bio: a.bio, country: a.country, verified: a.verified, hue: a.hue, imageUrl: artistImage(a), linkedUser: a.user?.username ?? null, tracks: a._count.tracks, albums: a._count.albums, followers: a._count.followers })) };
});

export const POST = route({ permission: "catalog:write" }, async ({ req, user }) => {
  const input = await body(req, artistUpsertSchema);
  let slug = slugify(input.name);
  if (await prisma.artist.findUnique({ where: { slug } })) slug = `${slug}-${Date.now().toString(36)}`;
  const a = await prisma.artist.create({ data: { ...input, slug } });
  await audit(user.id, "artist.create", `artist:${a.id}`, { name: a.name });
  return { artist: { id: a.id, slug: a.slug } };
});
