// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy DNA: taste profile from catalog, YouTube Music and Audius listening.
import { prisma } from "@openfy/database";
import { worldArtistHref } from "@openfy/shared";
import { artistImage } from "@/server/dto";
import { route } from "@/server/http";
import { tasteProfileWithArtists } from "@/server/services/recs";

export const GET = route({ auth: "required" }, async ({ req, user }) => {
  const tz = Number(req.nextUrl.searchParams.get("tz")) || 0;
  const { profile, worldArtists } = await tasteProfileWithArtists(user.id, tz);
  const top = profile.artists.slice(0, 8);
  const catalog = await prisma.artist.findMany({ where: { id: { in: top.map((a) => a.key).filter((k) => !k.startsWith("world:")) } }, select: { id: true, name: true, slug: true, imageUrl: true, hue: true } });
  const topArtists = top.map((a) => {
    const w = worldArtists.get(a.key);
    if (w) return { id: a.key, name: w.name, href: worldArtistHref({ provider: w.provider, artistId: w.artistId }), imageUrl: w.imageUrl, weight: a.weight };
    const art = catalog.find((x) => x.id === a.key);
    return art ? { id: art.id, name: art.name, href: `/artist/${art.slug}`, imageUrl: artistImage(art), weight: a.weight } : null;
  }).filter((a) => !!a);
  return { profile: { ...profile, artists: undefined }, topArtists };
});
