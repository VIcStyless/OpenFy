// SPDX-License-Identifier: AGPL-3.0-only
// Endless world-catalog radio from an Audius track, artist or genre.
import { genreFromSlug, WORLD_GENRES } from "@openfy/shared";
import { badRequest, route } from "@/server/http";
import { radio } from "@/server/services/world";

export const GET = route({ scope: "read", limit: { name: "world", max: 600, windowSec: 3600 } }, async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const type = sp.get("type");
  if (type !== "track" && type !== "artist" && type !== "genre" && type !== "youtube") throw badRequest("type must be track, artist, genre or youtube");
  let id = sp.get("id") ?? "";
  if (type === "youtube") {
    if (!/^[A-Z]{2}$/.test(id)) throw badRequest("Invalid region");
  } else if (type === "genre") {
    const g = genreFromSlug(id) ?? WORLD_GENRES.find((x) => x === id);
    if (!g) throw badRequest("Unknown genre");
    id = g;
  } else if (!/^[A-Za-z0-9]{1,32}$/.test(id)) throw badRequest("Invalid id");
  const round = Math.max(0, Math.min(500, Number(sp.get("round")) || 0));
  const exclude = new Set((sp.get("exclude") ?? "").split(",").filter((x) => /^[A-Za-z0-9_-]{1,32}$/.test(x)).slice(0, 200));
  return { items: await radio(type, id, round, exclude) };
});
