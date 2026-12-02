// SPDX-License-Identifier: AGPL-3.0-only
// "For you": personal picks from the world catalog (YouTube Music, plus Audius when the listener
// has it on), based on what they actually play. Candidates come from the artists they play,
// artists Audius considers similar, followed artists, their top genres (YouTube Music genre pages
// or Audius charts) and their country's chart; the shared ranker (`buildForYou`) removes recent
// repeats, limits each artist and mixes in new artists. Every pick carries a reason. Results are
// stable for a day and cached for 30 minutes per listener.
import "server-only";
import { prisma } from "@openfy/database";
import { buildForYou, genreKey, GENRES, sceneBySlug, youtubeGenreFor, youtubeGenreFromSlug, type ForYouCandidate, type WorldTrackDTO } from "@openfy/shared";
import { env } from "../env";
import { worldArtistKey, worldSignals } from "./recs";
import { artist as audiusArtist, CHART_REGIONS, newFromFollowed, relatedArtists, trending, youtubeArtist, youtubeChart, youtubeGenre, youtubeScene } from "./world";

const DAY = 86_400_000;
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const regionName = (r: string) => { try { return regionNames.of(r) ?? r; } catch { return r; } };

export interface ForYouItem { track: WorldTrackDTO; reason: string; isNewArtist: boolean }
export interface ForYouShelf { title: string; subtitle: string; href: string | null; items: ForYouItem[] }
export interface ForYouResult {
  /** True when there's no listening history yet: picks are popular songs, not personal ones. */
  coldStart: boolean;
  daily: ForYouItem[];
  fresh: ForYouItem[];
  because: ForYouShelf[];
  topArtists: string[];
}

const cache = new Map<string, { at: number; value: ForYouResult }>();

const songKey = (t: WorldTrackDTO) => `world:${t.provider}:${t.id}`;
const artistKeyOf = (t: WorldTrackDTO) => worldArtistKey(t.provider, t.artistId, t.artist);
/** Audius genre names for catalog genre slugs ("lofi" → "Lo-Fi"). */
const audiusGenre = (key: string) => GENRES.find((g) => g.slug === key)?.name ?? key;
const daySeed = (userId: string) => [...`${userId}:${Math.floor(Date.now() / DAY)}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) >>> 0;

export async function forYou(userId: string, region: string, opts: { audius?: boolean } = {}): Promise<ForYouResult> {
  const audius = opts.audius ?? true;
  const cacheKey = `${userId}:${region}:${audius ? "a" : "y"}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.value;
  const value = await compute(userId, region, audius);
  if (cache.size > 2000) cache.delete(cache.keys().next().value!);
  cache.set(cacheKey, { at: Date.now(), value });
  return value;
}

export function invalidateForYou(userId: string) {
  for (const k of cache.keys()) if (k.startsWith(`${userId}:`)) cache.delete(k);
}

async function compute(userId: string, region: string, audius: boolean): Promise<ForYouResult> {
  const { rows, artists } = await worldSignals(userId, 90);
  // Genres and scenes the listener picked (onboarding / Settings): they carry the mix until there's history.
  const settings = (await prisma.user.findUnique({ where: { id: userId }, select: { settings: true } }))?.settings as { favoriteGenres?: unknown } | null;
  const picked = (Array.isArray(settings?.favoriteGenres) ? settings!.favoriteGenres : []).filter((x): x is string => typeof x === "string").slice(0, 12);
  const follows = await prisma.worldFollow.findMany({ where: { userId, ...(audius ? {} : { provider: "youtube" }) }, select: { provider: true, artistId: true } });

  // What the listener plays: song counts, recent songs, artist and genre weights.
  const playCounts = new Map<string, number>();
  const recent = new Set<string>();
  const artistWeight = new Map<string, number>();
  const genreWeight = new Map<string, number>();
  for (const r of rows) {
    const t = r.worldTrack;
    const key = `world:${t.provider}:${t.externalId}`;
    playCounts.set(key, (playCounts.get(key) ?? 0) + 1);
    if (Date.now() - r.playedAt.getTime() < 7 * DAY) recent.add(key);
    const w = r.skipped ? -0.4 : r.completed ? 1 : 0.5;
    const a = worldArtistKey(t.provider, t.artistId, t.artist);
    artistWeight.set(a, (artistWeight.get(a) ?? 0) + w);
    const g = genreKey(t.genre);
    if (g) genreWeight.set(g, (genreWeight.get(g) ?? 0) + Math.max(0, w));
  }
  for (const f of follows) artistWeight.set(worldArtistKey(f.provider, f.artistId, ""), (artistWeight.get(worldArtistKey(f.provider, f.artistId, "")) ?? 0) + 2);
  const knownArtists = new Set([...artistWeight.keys()]);
  const topArtists = [...artistWeight.entries()].filter(([k, w]) => w > 0 && artists.has(k)).sort((a, b) => b[1] - a[1]).map(([k]) => artists.get(k)!);
  const topGenres = [...genreWeight.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([g]) => g);

  const byKey = new Map<string, WorldTrackDTO>();
  const candidates: ForYouCandidate[] = [];
  const add = (list: WorldTrackDTO[], source: ForYouCandidate["source"], reason: (t: WorldTrackDTO) => string) => {
    for (const t of list) {
      if (t.durationMs > 12 * 60_000) continue; // songs, not hour-long DJ sets
      const key = songKey(t);
      if (!byKey.has(key)) byKey.set(key, t);
      candidates.push({ key, artistKey: artistKeyOf(t), source, reason: reason(t), popularity: t.plays });
    }
  };
  const safe = <T,>(p: Promise<T>, fallback: T) => p.catch(() => fallback);

  const ytTop = topArtists.filter((a) => a.provider === "youtube" && a.artistId).slice(0, 4);
  const auTop = audius ? topArtists.filter((a) => a.provider === "audius" && a.artistId).slice(0, 4) : [];
  const shelves = new Map<string, { title: string; href: string | null; list: WorldTrackDTO[] }>();

  await Promise.all([
    // More from the artists they play.
    ...ytTop.map(async (a) => {
      if (!env.youtubeApiKey) return;
      const r = await safe(youtubeArtist(a.artistId!), null);
      if (!r) return;
      const list = [...r.popular, ...r.latest];
      add(list, "familiar", () => `More from ${a.name}`);
      shelves.set(a.key, { title: a.name, href: `/world/youtube/${a.artistId}`, list });
    }),
    ...auTop.map(async (a) => {
      const [own, related] = await Promise.all([safe(audiusArtist(a.artistId!), null), safe(relatedArtists(a.artistId!, 6), [])]);
      if (own) add(own.popular, "familiar", () => `More from ${a.name}`);
      const similar = await Promise.all(related.slice(0, 3).map((r) => safe(audiusArtist(r.id).then((x) => x.popular.slice(0, 6)), [] as WorldTrackDTO[])));
      const flat = similar.flat();
      add(flat, "related", () => `Because you like ${a.name}`);
      shelves.set(a.key, { title: a.name, href: `/world/artist/${a.artistId}`, list: [...flat, ...(own?.popular ?? [])] });
    }),
    // New releases from followed artists.
    safe(newFromFollowed(userId, { audius }), []).then((list) => add(list, "followed", (t) => `New from ${t.artist}, who you follow`)),
    // What's big in their genres: Audius charts, and YouTube Music genre pages (shared, kept two days).
    ...(audius ? topGenres.map((g) => safe(trending(audiusGenre(g), "week", 30), []).then((list) => add(list, "genre", () => `Trending in ${audiusGenre(g)}`))) : []),
    ...[...new Map(topGenres.map((g) => youtubeGenreFor(audiusGenre(g))).filter((g) => !!g).map((g) => [g!.slug, g!])).values()].slice(0, 2).map((g) =>
      safe(youtubeGenre(g.slug), null).then((r) => add(r?.tracks ?? [], "genre", () => `Popular in ${g.name}`))),
    // What's big in their country.
    safe(youtubeChart(region), null).then((list) => add(list ?? [], "chart", () => `Popular in ${regionName(region)}`)),
    // The genres and scenes they picked, while history is thin (each is one budgeted search, kept two days).
    ...(rows.length < 30 ? picked.slice(0, 3).map(async (slug) => {
      const genre = youtubeGenreFromSlug(slug);
      if (genre) { const r = await safe(youtubeGenre(genre.slug), null); add(r?.tracks ?? [], "genre", () => `Because you picked ${genre.name}`); return; }
      const scene = sceneBySlug(slug);
      if (scene) { const r = await safe(youtubeScene(scene.slug), null); add(r?.tracks ?? [], "genre", () => `Because you picked ${scene.name}`); }
    }) : []),
    // Cold start: the weekly Audius chart, or other countries' YouTube Music charts.
    rows.length < 5 && audius ? safe(trending(null, "week", 40), []).then((list) => add(list, "chart", () => "Trending on Audius this week")) : Promise.resolve(),
    ...(rows.length < 5 && !audius ? CHART_REGIONS.filter((r) => r !== region).slice(0, 2).map((r) => safe(youtubeChart(r), null).then((list) => add(list ?? [], "chart", () => `Popular in ${regionName(r)}`))) : []),
  ]);

  const seed = daySeed(userId);
  const toItems = (picks: ReturnType<typeof buildForYou>) => picks.map((p) => ({ track: byKey.get(p.key)!, reason: p.reason, isNewArtist: p.isNewArtist }));
  const daily = toItems(buildForYou({ candidates, playCounts, recent, knownArtists, seed, limit: 30, maxPerArtist: 2, newArtistShare: 0.4 }));
  const fresh = toItems(buildForYou({ candidates: candidates.filter((c) => c.source !== "familiar"), playCounts, recent, knownArtists, seed: seed + 1, limit: 20, maxPerArtist: 1, onlyNewArtists: true }));

  // "Because you listen to …": one shelf per top artist, songs not already in the Daily Mix first.
  const inDaily = new Set(daily.map((d) => songKey(d.track)));
  const because: ForYouShelf[] = [];
  for (const a of topArtists.slice(0, 3)) {
    const s = shelves.get(a.key);
    if (!s) continue;
    const seen = new Set<string>();
    const items = s.list
      .filter((t) => { const k = songKey(t); if (seen.has(k) || recent.has(k) || t.durationMs > 12 * 60_000) return false; seen.add(k); return true; })
      .sort((x, y) => Number(inDaily.has(songKey(x))) - Number(inDaily.has(songKey(y))))
      .slice(0, 14)
      .map((t) => ({ track: t, reason: artistKeyOf(t) === a.key ? `More from ${a.name}` : `Similar to ${a.name}`, isNewArtist: !knownArtists.has(artistKeyOf(t)) }));
    if (items.length >= 4) because.push({ title: `Because you listen to ${s.title}`, subtitle: a.provider === "youtube" ? "YouTube Music" : "Audius", href: s.href, items });
  }

  return { coldStart: rows.length < 5, daily, fresh, because, topArtists: topArtists.slice(0, 3).map((a) => a.name) };
}
