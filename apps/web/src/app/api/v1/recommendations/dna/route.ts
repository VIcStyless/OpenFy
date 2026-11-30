// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { artistImage } from "@/server/dto";
import { route } from "@/server/http";
import { tasteProfile } from "@/server/services/recs";

export const GET = route({ auth: "required" }, async ({ req, user }) => {
  const tz = Number(req.nextUrl.searchParams.get("tz")) || 0;
  const profile = await tasteProfile(user.id, tz);
  const artists = await prisma.artist.findMany({ where: { id: { in: profile.artists.slice(0, 6).map((a) => a.key) } }, select: { id: true, name: true, slug: true, imageUrl: true, hue: true } });
  return {
    profile: { ...profile, artists: undefined },
    topArtists: profile.artists.slice(0, 6).map((a) => { const art = artists.find((x) => x.id === a.key); return art ? { id: art.id, name: art.name, slug: art.slug, imageUrl: artistImage(art), weight: a.weight } : null; }).filter(Boolean),
  };
});
