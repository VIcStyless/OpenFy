// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy DNA, Discover, Radio, Mix and Vibe — server orchestration around the shared algorithms.
import "server-only";
import { prisma } from "@openfy/database";
import {
  computeTasteProfile, evaluateSmartPlaylist, orderMix, parseVibe, radioStation, rankByVibe, recommendForProfile,
  type EnergyCurve, type RadioSeed, type SmartPlaylistRules, type TasteProfile,
} from "@openfy/shared";
import { catalogFeatures } from "./features";

const DAY = 86_400_000;

export async function listeningSignals(userId: string, days = 180) {
  const [plays, likes] = await Promise.all([
    prisma.playEvent.findMany({
      where: { userId, playedAt: { gte: new Date(Date.now() - days * DAY) } },
      orderBy: { playedAt: "desc" },
      take: 2000,
      select: { trackId: true, playedAt: true, msPlayed: true, completed: true, skipped: true },
    }),
    prisma.likedTrack.findMany({ where: { userId }, select: { trackId: true } }),
  ]);
  return { plays, likedIds: likes.map((l) => l.trackId) };
}

export async function tasteProfile(userId: string, tzOffset = 0): Promise<TasteProfile> {
  const [{ byId }, { plays, likedIds }] = await Promise.all([catalogFeatures(), listeningSignals(userId)]);
  return computeTasteProfile({ tracks: byId, listens: plays, likedTrackIds: likedIds, timezoneOffsetMinutes: tzOffset });
}

export async function discover(userId: string | null, limit = 30, exclude: string[] = []) {
  const { tracks } = await catalogFeatures();
  if (!userId) {
    const profile = computeTasteProfile({ tracks: new Map(), listens: [] });
    return recommendForProfile(profile, { candidates: tracks, limit, exclude: new Set(exclude) });
  }
  const { byId } = await catalogFeatures();
  const { plays, likedIds } = await listeningSignals(userId);
  const profile = computeTasteProfile({ tracks: byId, listens: plays, likedTrackIds: likedIds });
  const recent = new Map<string, number>();
  for (const p of plays) if (!recent.has(p.trackId)) recent.set(p.trackId, p.playedAt.getTime());
  return recommendForProfile(profile, { candidates: tracks, recentlyPlayed: recent, liked: new Set(likedIds), limit, exclude: new Set(exclude) });
}

export type RadioSeedInput = { type: "track" | "artist" | "genre" | "mood" | "dna"; id: string };

export async function radio(seed: RadioSeedInput, userId: string | null, exclude: string[], round: number, limit = 15) {
  const { tracks, byId } = await catalogFeatures();
  let s: RadioSeed;
  switch (seed.type) {
    case "track": s = { type: "track", tracks: [byId.get(seed.id)].filter((t) => !!t) as typeof tracks }; break;
    case "artist": s = { type: "artist", artistId: seed.id, tracks: tracks.filter((t) => t.artistId === seed.id) }; break;
    case "genre": s = { type: "genre", slug: seed.id }; break;
    case "mood": s = { type: "mood", slug: seed.id }; break;
    default: s = { type: "profile", profile: userId ? await tasteProfile(userId) : computeTasteProfile({ tracks: byId, listens: [] }) };
  }
  let recs = radioStation(s, { candidates: tracks, exclude: new Set(exclude), round, limit });
  // Endless: when the catalog is exhausted, start over (excluding only the most recent picks).
  if (recs.length < Math.min(limit, 5)) recs = radioStation(s, { candidates: tracks, exclude: new Set(exclude.slice(-8)), round: round + 1, limit });
  return recs;
}

export async function mix(trackIds: string[], curve: EnergyCurve) {
  const { byId } = await catalogFeatures();
  const feats = trackIds.map((id) => byId.get(id)).filter((t) => !!t) as NonNullable<ReturnType<typeof byId.get>>[];
  return orderMix(feats, curve);
}

export async function vibe(text: string, limit = 25) {
  const { tracks } = await catalogFeatures();
  const v = parseVibe(text);
  return { vibe: v, ranked: rankByVibe(tracks, v, limit) };
}

export async function resolveSmart(rules: SmartPlaylistRules, userId: string | null, seed = 42) {
  const { tracks } = await catalogFeatures();
  const liked = userId ? new Set((await prisma.likedTrack.findMany({ where: { userId }, select: { trackId: true } })).map((l) => l.trackId)) : new Set<string>();
  return evaluateSmartPlaylist(tracks, rules, { liked, seed });
}

/** Trending: plays in the last 7 days. */
export async function trending(limit = 20) {
  const rows = await prisma.playEvent.groupBy({
    by: ["trackId"],
    where: { playedAt: { gte: new Date(Date.now() - 7 * DAY) }, track: { status: "PUBLISHED" } },
    _count: { trackId: true },
    orderBy: { _count: { trackId: "desc" } },
    take: limit,
  });
  return rows.map((r) => ({ trackId: r.trackId, plays: r._count.trackId }));
}
