// SPDX-License-Identifier: AGPL-3.0-only
// Lyrics for the song that is playing, from any source.
//   ?trackId=<OpenFy track>                         artist-provided lyrics, else a lookup
//   ?title=&artist=[&album=][&duration=<seconds>]   lookup (world catalog, YouTube, local files)
import { prisma } from "@openfy/database";
import { lyricsFromText, type LyricsDTO } from "@openfy/shared";
import { z } from "zod";
import { ApiError, route } from "@/server/http";
import { findLyrics, lyricsLookupEnabled } from "@/server/services/lyrics";

const query = z.object({
  trackId: z.string().max(40).optional(),
  title: z.string().trim().max(200).optional(),
  artist: z.string().trim().max(200).optional(),
  album: z.string().trim().max(200).optional(),
  duration: z.coerce.number().min(0).max(4 * 3600).optional(),
});

export const GET = route({ auth: "optional", limit: { name: "lyrics", max: 240, windowSec: 3600 } }, async ({ req }) => {
  const q = query.parse(Object.fromEntries(req.nextUrl.searchParams));
  let lookup = q.title && q.artist ? { title: q.title, artist: q.artist, album: q.album ?? null, durationSec: q.duration ?? null } : null;
  if (q.trackId) {
    const t = await prisma.track.findFirst({
      where: { id: q.trackId, status: "PUBLISHED" },
      select: { lyrics: true, title: true, durationMs: true, artist: { select: { name: true } }, album: { select: { title: true } } },
    });
    if (!t) throw new ApiError(404, "Track not found", "not_found");
    const own = t.lyrics ? lyricsFromText(t.lyrics, "openfy", t.durationMs / 1000) : null;
    if (own) return { lyrics: own, lookup: lyricsLookupEnabled() };
    lookup = { title: t.title, artist: t.artist.name, album: t.album?.title ?? null, durationSec: t.durationMs / 1000 };
  }
  if (!lookup) throw new ApiError(422, "Give a trackId, or a title and an artist", "validation");
  let lyrics: LyricsDTO | null;
  try {
    lyrics = await findLyrics(lookup);
  } catch {
    throw new ApiError(503, "Lyrics are unavailable right now. Try again in a moment.", "unavailable");
  }
  return { lyrics, lookup: lyricsLookupEnabled() };
});
