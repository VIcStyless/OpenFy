// SPDX-License-Identifier: AGPL-3.0-only
// Catalog feature cache used by recommendations, radio, mix and smart playlists.
// Small catalogs fit comfortably in memory; the cache is refreshed every minute.
import "server-only";
import { prisma } from "@openfy/database";
import type { SmartTrack } from "@openfy/shared";

let cache: { at: number; tracks: SmartTrack[]; byId: Map<string, SmartTrack> } | null = null;
const TTL = 60_000;

export async function catalogFeatures() {
  if (cache && Date.now() - cache.at < TTL) return cache;
  const rows = await prisma.track.findMany({
    where: { status: "PUBLISHED" },
    select: {
      id: true, artistId: true, bpm: true, camelotKey: true, energy: true, valence: true, danceability: true, acousticness: true,
      playCount: true, durationMs: true, releaseDate: true, genre: { select: { slug: true } }, moods: { select: { slug: true } }, artist: { select: { name: true } },
    },
  });
  const tracks: SmartTrack[] = rows.map((r) => ({
    id: r.id, artistId: r.artistId, artistName: r.artist.name, genre: r.genre?.slug ?? null, moods: r.moods.map((m) => m.slug),
    bpm: r.bpm, camelotKey: r.camelotKey, energy: r.energy, valence: r.valence, danceability: r.danceability, acousticness: r.acousticness,
    playCount: r.playCount, durationMs: r.durationMs, releaseDate: r.releaseDate,
  }));
  cache = { at: Date.now(), tracks, byId: new Map(tracks.map((t) => [t.id, t])) };
  return cache;
}

export function invalidateFeatures() {
  cache = null;
}
