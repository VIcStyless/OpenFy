// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { albumUpsertSchema, can, slugify } from "@openfy/shared";
import { albumCover } from "@/server/dto";
import { body, forbidden, notFound, route } from "@/server/http";
import { audit } from "@/server/log";

export const GET = route({ auth: "required" }, async ({ req, user }) => {
  const staff = can(user.role, "catalog:write") || can(user.role, "uploads:review");
  if (!staff && !can(user.role, "uploads:create")) throw forbidden();
  const artistId = req.nextUrl.searchParams.get("artist") ?? undefined;
  const rows = await prisma.album.findMany({
    where: { ...(artistId ? { artistId } : {}), ...(staff ? {} : { artist: { userId: user.id } }) },
    orderBy: { releaseDate: "desc" },
    include: { artist: { select: { id: true, name: true } }, _count: { select: { tracks: true } } },
  });
  return { items: rows.map((a) => ({ id: a.id, title: a.title, slug: a.slug, type: a.type, releaseDate: a.releaseDate.toISOString(), label: a.label, description: a.description, hue: a.hue, coverUrl: albumCover(a), artist: a.artist, tracks: a._count.tracks })) };
});

export const POST = route({ auth: "required", sessionOnly: true }, async ({ req, user }) => {
  const input = await body(req, albumUpsertSchema);
  const artist = await prisma.artist.findUnique({ where: { id: input.artistId } });
  if (!artist) throw notFound("Artist");
  if (!can(user.role, "catalog:write") && artist.userId !== user.id) throw forbidden();
  let slug = slugify(`${artist.name}-${input.title}`);
  if (await prisma.album.findUnique({ where: { slug } })) slug = `${slug}-${Date.now().toString(36)}`;
  const a = await prisma.album.create({ data: { ...input, slug } });
  await audit(user.id, "album.create", `album:${a.id}`, { title: a.title });
  return { album: { id: a.id, slug: a.slug } };
});
