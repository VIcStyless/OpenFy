// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy DNA, Discover, Radio, Mix and Vibe — server orchestration around the shared algorithms.
import "server-only";
import { prisma } from "@openfy/database";
import {
  GENRES, MOOD_GENRES, computeTasteProfile, evaluateSmartPlaylist, orderMix, parseVibe, primaryArtist, radioStation, rankByVibe, recommendForProfile, worldTrackFeatures, youtubeGenreFor,
  type EnergyCurve, type ListenSignal, type WorldTrackDTO, type RadioSeed, type SmartPlaylistRules, type TasteProfile, type TrackFeatures,
} from "@openfy/shared";
import { catalogFeatures } from "./features";
import { search as worldSearch, trending as trendingWorld, youtubeGenre, youtubeSearch, youtubeSearchAvailable } from "./world";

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

/** Key that groups a world artist's songs: the provider's artist id (YouTube channel, Audius user), else the name. */
export const worldArtistKey = (provider: string, artistId: string | null, name: string) => `world:${provider}:${artistId ?? name.trim().toLowerCase()}`;

export interface WorldArtistRef { key: string; provider: "youtube" | "audius"; artistId: string | null; name: string; imageUrl: string }

/** World-catalog plays (YouTube Music, Audius) as listening signals, with genre-based features. */
export async function worldSignals(userId: string, days = 180) {
  const rows = await prisma.worldPlay.findMany({
    where: { userId, playedAt: { gte: new Date(Date.now() - days * DAY) } },
    orderBy: { playedAt: "desc" },
    take: 2000,
    select: {
      playedAt: true, msPlayed: true, completed: true, skipped: true,
      worldTrack: { select: { provider: true, externalId: true, title: true, artist: true, artistId: true, artworkUrl: true, genre: true, durationMs: true } },
    },
  });
  const features = new Map<string, TrackFeatures>();
  const artists = new Map<string, WorldArtistRef>();
  const listens: ListenSignal[] = [];
  for (const r of rows) {
    const t = r.worldTrack;
    const key = `world:${t.provider}:${t.externalId}`;
    const artistKey = worldArtistKey(t.provider, t.artistId, t.artist);
    if (!features.has(key)) features.set(key, worldTrackFeatures({ key, artistKey, genre: t.genre, durationMs: t.durationMs }));
    if (!artists.has(artistKey)) artists.set(artistKey, { key: artistKey, provider: t.provider as WorldArtistRef["provider"], artistId: t.artistId, name: primaryArtist(t.artist), imageUrl: t.artworkUrl });
    listens.push({ trackId: key, playedAt: r.playedAt, msPlayed: r.msPlayed, completed: r.completed, skipped: r.skipped });
  }
  return { features, artists, listens, rows };
}

/** Taste profile from everything the user plays: OpenFy catalog, likes, YouTube Music and Audius. */
export async function tasteProfileWithArtists(userId: string, tzOffset = 0) {
  const [{ byId }, { plays, likedIds }, world] = await Promise.all([catalogFeatures(), listeningSignals(userId), worldSignals(userId)]);
  const tracks = new Map<string, TrackFeatures>(byId);
  for (const [k, f] of world.features) tracks.set(k, f);
  const profile = computeTasteProfile({ tracks, listens: [...plays, ...world.listens], likedTrackIds: likedIds, timezoneOffsetMinutes: tzOffset });
  return { profile, worldArtists: world.artists };
}

export async function tasteProfile(userId: string, tzOffset = 0): Promise<TasteProfile> {
  return (await tasteProfileWithArtists(userId, tzOffset)).profile;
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

/**
 * Vibe over the world catalog: songs matching the words (Audius search, and YouTube Music search
 * within the server's budget) plus the charts of the genres the text mentions, ranked by how well
 * their genre fits the mood, tempo and energy described. At most two songs per artist.
 */
export async function vibeWorld(text: string, allowYoutubeSearch: () => boolean, limit = 30, opts: { audius?: boolean } = {}) {
  const v = parseVibe(text);
  const q = text.trim().slice(0, 120);
  const audius = opts.audius ?? true;
  // Genres named in the text, then genres that usually fit the moods it describes.
  const genres = [...new Set([...v.genres.map((g) => GENRES.find((x) => x.slug === g)?.name ?? g), ...v.moods.flatMap((m) => MOOD_GENRES[m] ?? [])])].slice(0, 3);
  // YouTube Music genre charts (one search each, shared and kept two days): the best-fitting one.
  const ytGenre = genres.map((g) => youtubeGenreFor(g)).find(Boolean);
  const [audiusHits, ytHits, ytChart, ...charts] = await Promise.all([
    audius && q.length >= 2 ? worldSearch(q).then((r) => r.tracks).catch(() => [] as WorldTrackDTO[]) : Promise.resolve([] as WorldTrackDTO[]),
    q.length >= 2 && youtubeSearchAvailable() ? youtubeSearch(q, allowYoutubeSearch).catch(() => [] as WorldTrackDTO[]) : Promise.resolve([] as WorldTrackDTO[]),
    ytGenre && youtubeSearchAvailable() ? youtubeGenre(ytGenre.slug).then((g) => g.tracks).catch(() => [] as WorldTrackDTO[]) : Promise.resolve([] as WorldTrackDTO[]),
    ...(audius ? genres.map((g) => trendingWorld(g, "month", 40).catch(() => [] as WorldTrackDTO[])) : []),
  ]);
  const pool = new Map<string, { t: WorldTrackDTO; bonus: number }>();
  // Songs, not hour-long DJ mixes or compilations.
  const put = (list: WorldTrackDTO[], weight: number) => list.filter((t) => !t.durationMs || t.durationMs <= 12 * 60_000).forEach((t, i) => {
    const key = `world:${t.provider}:${t.id}`;
    const bonus = weight * (1 - i / Math.max(1, list.length));
    const prev = pool.get(key);
    if (!prev || prev.bonus < bonus) pool.set(key, { t, bonus });
  });
  put(ytHits ?? [], 1.6);
  put(audiusHits, 1.2);
  put(ytChart, 0.7);
  for (const c of charts) put(c, 0.6);
  const feats = [...pool.entries()].map(([key, { t }]) => worldTrackFeatures({ key, artistKey: `${t.provider}:${t.artistId ?? t.artist}`, genre: t.genre, durationMs: t.durationMs, bpm: t.bpm, plays: t.plays }));
  const fit = new Map(rankByVibe(feats, v, feats.length).map((r) => [r.trackId, r.score]));
  const ranked = feats
    .map((f) => ({ f, score: (fit.get(f.id) ?? 0) + pool.get(f.id)!.bonus }))
    .sort((a, b) => b.score - a.score);
  const perArtist = new Map<string, number>();
  const out: WorldTrackDTO[] = [];
  for (const { f } of ranked) {
    const n = perArtist.get(f.artistId) ?? 0;
    if (n >= 2) continue;
    perArtist.set(f.artistId, n + 1);
    out.push(pool.get(f.id)!.t);
    if (out.length >= limit) break;
  }
  return { vibe: v, tracks: out };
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
