// SPDX-License-Identifier: AGPL-3.0-only
// Endless world-catalog radio: from an Audius track, artist or genre, or from a YouTube Music song
// (ytsong), channel (ytartist) or genre (ytgenre); "youtube" = the region's top songs.
import { genreFromSlug, WORLD_GENRES, youtubeGenreFromSlug } from "@openfy/shared";
import { badRequest, route } from "@/server/http";
import { radio, youtubeRadio } from "@/server/services/world";

const TYPES = new Set(["track", "artist", "genre", "youtube", "ytsong", "ytartist", "ytgenre"]);

export const GET = route({ scope: "read", limit: { name: "world", max: 600, windowSec: 3600 } }, async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const type = sp.get("type") ?? "";
  if (!TYPES.has(type)) throw badRequest("type must be track, artist, genre, youtube, ytsong, ytartist or ytgenre");
  let id = sp.get("id") ?? "";
  const round = Math.max(0, Math.min(500, Number(sp.get("round")) || 0));
  const exclude = new Set((sp.get("exclude") ?? "").split(",").filter((x) => /^[A-Za-z0-9_-]{1,32}$/.test(x)).slice(0, 200));
  const region = /^[A-Z]{2}$/.test(sp.get("region") ?? "") ? sp.get("region")! : "US";

  if (type === "ytsong" || type === "ytartist" || type === "ytgenre") {
    const ok = type === "ytsong" ? /^[A-Za-z0-9_-]{11}$/.test(id) : type === "ytartist" ? /^UC[A-Za-z0-9_-]{22}$/.test(id) : !!youtubeGenreFromSlug(id);
    if (!ok) throw badRequest("Invalid id");
    return { items: await youtubeRadio(type === "ytsong" ? "song" : type === "ytartist" ? "artist" : "genre", id, region, round, exclude) };
  }
  if (type === "youtube") {
    if (!/^[A-Z]{2}$/.test(id)) throw badRequest("Invalid region");
  } else if (type === "genre") {
    const g = genreFromSlug(id) ?? WORLD_GENRES.find((x) => x === id);
    if (!g) throw badRequest("Unknown genre");
    id = g;
  } else if (!/^[A-Za-z0-9]{1,32}$/.test(id)) throw badRequest("Invalid id");
  return { items: await radio(type as "track" | "artist" | "genre" | "youtube", id, round, exclude) };
});
