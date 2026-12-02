"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Universal search: OpenFy's catalog, YouTube Music, Audius (when the listener has it on), files on
// this device and SoundCloud, with tabs, filters, sorting and suggestions.
//
// Costs are respected: YouTube allows about 100 searches a day for the whole server, so it is
// asked only once the query settles; SoundCloud (when configured) likewise; the OpenFy catalog,
// Audius and the local library answer live while typing.
import {
  DURATION_FILTERS, fitsDuration, rankResults, SCENES, suggest, YOUTUBE_GENRES,
  type AlbumDTO, type ArtistDTO, type DurationFilter, type PlaylistDTO, type PublicUserDTO, type ResultSort, type SoundCloudPlaylistDTO,
  type SoundCloudTrackDTO, type SoundCloudUserDTO, type TrackDTO, type WorldArtistDTO, type WorldPlaylistDTO, type WorldTrackDTO,
} from "@openfy/shared";
import { AlertCircle, Clock, HardDrive, Music2, Play, Search as SearchIcon, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { LocalTrackList, searchLocal, useLocalLibrary } from "@/components/local-tracks";
import { AlbumCard, ArtistCard, MediaCard, PlaylistCard, TrackList, type Row } from "@/components/music";
import { PoweredBySoundCloud, SoundCloudCreatorCard, SoundCloudPlaylistCard, SoundCloudSetup, SoundCloudTrackList } from "@/components/soundcloud";
import { Cover, Empty, Section, Shelf, Skeleton, cn } from "@/components/ui";
import { WorldArtistCard, WorldPlaylistCard } from "@/components/world";
import { playAlbum, playPlaylist } from "@/lib/actions";
import { useApi } from "@/lib/api";
import { fromDTO, fromWorld, usePlayer } from "@/lib/player";
import { useProviders } from "@/lib/providers";
import { useMe } from "@/lib/session";
import { useSources } from "@/lib/sources";

type Tab = "all" | "tracks" | "artists" | "albums" | "playlists" | "local" | "soundcloud" | "people";
type SourceFilter = "all" | "catalog" | "youtube" | "audius";

interface CatalogResults { tracks: TrackDTO[]; artists: ArtistDTO[]; albums: AlbumDTO[]; playlists: PlaylistDTO[]; users: PublicUserDTO[] }
interface AudiusResults { tracks: WorldTrackDTO[]; artists: WorldArtistDTO[]; playlists: WorldPlaylistDTO[] }

// ── Device-local history ─────────────────────────────────────────
const RECENT_KEY = "openfy:recent-searches";
const ARTISTS_KEY = "openfy:recent-artists";
interface RecentArtist { name: string; href: string; image: string }

function readList<T>(key: string, valid: (x: unknown) => x is T, max: number): T[] {
  try { const v = JSON.parse(localStorage.getItem(key) ?? "[]"); return Array.isArray(v) ? v.filter(valid).slice(0, max) : []; } catch { return []; }
}
function writeList(key: string, list: unknown[], max: number) {
  try { localStorage.setItem(key, JSON.stringify(list.slice(0, max))); } catch { /* storage unavailable */ }
}
const isString = (x: unknown): x is string => typeof x === "string";
const isArtist = (x: unknown): x is RecentArtist => !!x && typeof (x as RecentArtist).name === "string" && typeof (x as RecentArtist).href === "string" && (x as RecentArtist).href.startsWith("/");
const readRecent = () => readList(RECENT_KEY, isString, 12);
const readArtists = () => readList(ARTISTS_KEY, isArtist, 10);
/** Searches and artists opened from search are remembered on this device only. */
function rememberSearch(q: string) {
  const v = q.trim();
  if (v.length < 2) return;
  writeList(RECENT_KEY, [v, ...readRecent().filter((x) => x.toLowerCase() !== v.toLowerCase())], 12);
}
function rememberArtist(a: RecentArtist) {
  writeList(ARTISTS_KEY, [a, ...readArtists().filter((x) => x.href !== a.href)], 10);
}

function useSettled<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

// ── Landing (no query) ───────────────────────────────────────────
function Landing() {
  const [recent, setRecent] = useState<string[]>([]);
  const [artists, setArtists] = useState<RecentArtist[]>([]);
  useEffect(() => { setRecent(readRecent()); setArtists(readArtists()); }, []);
  const { data: explore } = useApi<{ genres: { slug: string; name: string; hue: number; trackCount: number }[]; moods: { slug: string; name: string; hue: number }[] }>("explore");
  const catalogGenres = explore?.genres.filter((g) => g.trackCount > 0) ?? [];
  const removeRecent = (x: string) => { const next = recent.filter((y) => y !== x); writeList(RECENT_KEY, next, 12); setRecent(next); };
  return (
    <div className="space-y-10">
      {recent.length > 0 && (
        <Section title="Recent searches" action={<button onClick={() => { writeList(RECENT_KEY, [], 12); setRecent([]); }} className="text-xs font-semibold text-muted hover:text-fg">Clear</button>}>
          <div className="flex flex-wrap gap-2">
            {recent.map((x) => (
              <span key={x} className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] py-1 pl-3 pr-1 text-sm">
                <Link href={`/search?q=${encodeURIComponent(x)}`} className="flex items-center gap-1.5 hover:text-accent"><Clock className="size-3.5 text-muted" />{x}</Link>
                <button onClick={() => removeRecent(x)} aria-label={`Remove “${x}” from recent searches`} className="grid size-6 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-fg"><X className="size-3.5" /></button>
              </span>
            ))}
          </div>
        </Section>
      )}
      {artists.length > 0 && (
        <Section title="Artists you looked up" action={<button onClick={() => { writeList(ARTISTS_KEY, [], 10); setArtists([]); }} className="text-xs font-semibold text-muted hover:text-fg">Clear</button>}>
          <Shelf>{artists.map((a) => <MediaCard key={a.href} href={a.href} cover={a.image || `/api/v1/art/artist/${encodeURIComponent(a.name)}`} title={a.name} subtitle="Artist" round />)}</Shelf>
        </Section>
      )}
      <Section title="Browse all" subtitle="YouTube Music genres">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {YOUTUBE_GENRES.map((g, i) => {
            const hue = (i * 47 + 262) % 360;
            return (
              <Link key={g.slug} href={`/world/genre/${g.slug}`} className="group relative h-28 overflow-hidden rounded-2xl p-4 text-snow transition duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/40" style={{ background: `linear-gradient(135deg, hsl(${hue} 65% 42%), hsl(${(hue + 50) % 360} 70% 18%))` }}>
                <span className="text-lg font-bold drop-shadow">{g.name}</span>
                <Cover src={`/api/v1/art/genre/${g.slug}?hue=${hue}`} alt="" className="absolute -bottom-3 -right-3 size-20 rotate-[20deg] shadow-xl transition duration-500 group-hover:rotate-[8deg] group-hover:scale-105" rounded="rounded-lg" />
              </Link>
            );
          })}
        </div>
      </Section>
      <Section title="Underground scenes" subtitle="Discover" href="/discover">
        <div className="flex flex-wrap gap-2">
          {SCENES.map((s) => (
            <Link key={s.slug} href={`/discover/${s.slug}`} className="h-10 rounded-full bg-white/[0.06] px-5 text-sm font-semibold leading-10 transition hover:bg-white/[0.12]">{s.name}</Link>
          ))}
        </div>
      </Section>
      {catalogGenres.length > 0 && (
        <Section title="On OpenFy" subtitle="Genres and moods from this server's artists">
          <div className="flex flex-wrap gap-2">
            {catalogGenres.map((g) => <Link key={g.slug} href={`/explore/genre/${g.slug}`} className="h-10 rounded-full px-5 text-sm font-semibold leading-10 text-snow transition hover:brightness-125" style={{ background: `hsl(${g.hue} 60% 30% / .7)` }}>{g.name}</Link>)}
            {explore?.moods.map((m) => <Link key={m.slug} href={`/explore/mood/${m.slug}`} className="h-10 rounded-full bg-white/[0.06] px-5 text-sm font-semibold leading-10 transition hover:bg-white/[0.12]">{m.name}</Link>)}
          </div>
        </Section>
      )}
    </div>
  );
}

// ── Results ──────────────────────────────────────────────────────
function Notice({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "warn" }) {
  return <p className={cn("flex items-start gap-2 rounded-xl p-3 text-sm", tone === "warn" ? "bg-amber-400/10 text-amber-200" : "bg-white/[0.04] text-muted")}><AlertCircle className="mt-0.5 size-4 shrink-0" />{children}</p>;
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return <button onClick={onClick} aria-pressed={active} className={cn("h-8 shrink-0 rounded-full px-3.5 text-xs font-semibold transition", active ? "bg-fg text-bg" : "bg-white/[0.06] text-fg/80 hover:bg-white/10")}>{children}</button>;
}

const rowView = (r: Row) => r.kind === "world"
  ? { title: r.title, artist: r.artist, durationMs: r.durationMs, plays: r.plays }
  : { title: r.title, artist: r.artist.name, durationMs: r.durationMs, plays: r.playCount };
const rowSource = (r: Row): SourceFilter => (r.kind === "world" ? r.provider : "catalog");

function Results({ q }: { q: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const tab = (params.get("tab") as Tab | null) ?? "all";
  const setTab = (t: Tab) => router.replace(`/search?q=${encodeURIComponent(q)}${t === "all" ? "" : `&tab=${t}`}`, { scroll: false });
  const [source, setSource] = useState<SourceFilter>("all");
  const [duration, setDuration] = useState<DurationFilter>("any");
  const [sort, setSort] = useState<ResultSort>("relevance");
  const { me } = useMe();
  const src = useSources();
  const prov = useProviders();
  const settled = useSettled(q, 1200);
  const isSettled = settled === q;
  useEffect(() => { if (isSettled) rememberSearch(settled); }, [settled, isSettled]);

  const catalogType = tab === "people" ? "users" : ["tracks", "artists", "albums", "playlists"].includes(tab) ? tab : "all";
  const catalog = useApi<CatalogResults>(["all", "tracks", "artists", "albums", "playlists", "people"].includes(tab) ? `search?q=${encodeURIComponent(q)}&type=${catalogType}` : null);
  const wantWorld = ["all", "tracks", "artists", "albums", "playlists"].includes(tab);
  const audius = useApi<AudiusResults>(src.ready && src.audius && wantWorld && q.length >= 2 ? `world/search?q=${encodeURIComponent(q)}&youtube=0&audius=1` : null);
  const yt = useApi<{ youtube: WorldTrackDTO[] | null; youtubeAvailable: boolean }>(src.ready && ["all", "tracks", "artists"].includes(tab) && settled.length >= 3 && isSettled ? `world/search?q=${encodeURIComponent(settled)}&audius=0` : null);
  const scTracks = useApi<{ tracks: SoundCloudTrackDTO[]; cursor: string | null }>(prov.soundcloud.search && me && ["all", "soundcloud"].includes(tab) && settled.length >= 2 && isSettled ? `soundcloud/search?type=tracks&q=${encodeURIComponent(settled)}` : null);
  const scUsers = useApi<{ users: SoundCloudUserDTO[] }>(prov.soundcloud.search && me && tab === "soundcloud" && settled.length >= 2 && isSettled ? `soundcloud/search?type=users&q=${encodeURIComponent(settled)}` : null);
  const scLists = useApi<{ playlists: SoundCloudPlaylistDTO[] }>(prov.soundcloud.search && me && tab === "soundcloud" && settled.length >= 2 && isSettled ? `soundcloud/search?type=playlists&q=${encodeURIComponent(settled)}` : null);
  const mine = useApi<{ items: PlaylistDTO[] }>(me && ["all", "playlists"].includes(tab) ? "playlists" : null);
  const local = useLocalLibrary(["all", "local"].includes(tab));

  const ytTracks = useMemo(() => (isSettled ? yt.data?.youtube ?? [] : []), [isSettled, yt.data]);
  const ytLimited = isSettled && !!yt.data && !yt.data.youtube?.length && !yt.data.youtubeAvailable;
  const localHits = useMemo(() => (local ? searchLocal(local, q) : []), [local, q]);
  const myPlaylists = (mine.data?.items ?? []).filter((p) => p.title.toLowerCase().includes(q.toLowerCase()));

  // One list of songs from the catalog, YouTube and Audius, ranked together.
  const rows: Row[] = useMemo(() => [
    ...ytTracks.map((t) => ({ ...t, kind: "world" as const })),
    ...(catalog.data?.tracks ?? []),
    ...(audius.data?.tracks ?? []).map((t) => ({ ...t, kind: "world" as const })),
  ], [ytTracks, catalog.data, audius.data]);
  const ranked = useMemo(
    () => rankResults(rows.filter((r) => (source === "all" || rowSource(r) === source) && fitsDuration(r.durationMs, duration)), q, sort, rowView),
    [rows, source, duration, sort, q],
  );

  // Suggestions: completions from names already on screen or on this device (no extra requests).
  const suggestions = useMemo(() => suggest(q, [
    ...readRecent(),
    ...(catalog.data?.artists.map((a) => a.name) ?? []),
    ...(audius.data?.artists.map((a) => a.name) ?? []),
    ...ytTracks.map((t) => t.artist),
    ...(local ?? []).flatMap((t) => [t.artist, t.album]),
    ...(mine.data?.items.map((p) => p.title) ?? []),
    ...YOUTUBE_GENRES.map((g) => g.name),
    ...SCENES.map((s) => s.name),
  ], 6), [q, catalog.data, audius.data, ytTracks, local, mine.data]);

  // Artists from every source; YouTube channels come from the songs found.
  const ytArtists = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; avatarUrl: string; followers: number; verified: boolean; provider: "youtube" }>();
    for (const t of ytTracks) if (t.artistId && !seen.has(t.artistId)) seen.set(t.artistId, { id: t.artistId, name: t.artist, avatarUrl: t.artworkUrl, followers: 0, verified: false, provider: "youtube" });
    return [...seen.values()].slice(0, 12);
  }, [ytTracks]);
  const audiusAlbums = audius.data?.playlists.filter((p) => p.isAlbum) ?? [];
  const audiusPlaylists = audius.data?.playlists.filter((p) => !p.isAlbum) ?? [];
  const artistCount = (catalog.data?.artists.length ?? 0) + (audius.data?.artists.length ?? 0) + ytArtists.length;

  const loadingSongs = (catalog.isLoading && !catalog.data) || (!isSettled && !ytTracks.length) || (yt.isLoading && !yt.data);
  const nothing = isSettled && !catalog.isLoading && !yt.isLoading && !audius.isLoading && !rows.length && !artistCount && !localHits.length
    && !(catalog.data?.albums.length || catalog.data?.playlists.length || catalog.data?.users.length || audius.data?.playlists.length || myPlaylists.length || scTracks.data?.tracks.length);

  const ctx = { type: "search", id: q, label: `“${q}”`, href: `/search?q=${encodeURIComponent(q)}` };
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "all", label: "All" },
    { id: "tracks", label: "Songs" },
    { id: "artists", label: "Artists" },
    { id: "albums", label: "Albums" },
    { id: "playlists", label: "Playlists" },
    { id: "local", label: "Local files", count: local && localHits.length ? localHits.length : undefined },
    { id: "soundcloud", label: "SoundCloud" },
    { id: "people", label: "People" },
  ];

  // An array (not a fragment) so shelves and grids lay out each card.
  const artistsBlock = [
    ...(catalog.data?.artists ?? []).map((a) => <div key={`c-${a.id}`} onClickCapture={() => rememberArtist({ name: a.name, href: `/artist/${a.slug}`, image: a.imageUrl })}><ArtistCard artist={a} /></div>),
    ...(audius.data?.artists ?? []).map((a) => <div key={`a-${a.id}`} onClickCapture={() => rememberArtist({ name: a.name, href: `/world/artist/${a.id}`, image: a.avatarUrl })}><WorldArtistCard artist={a} /></div>),
    ...ytArtists.map((a) => <div key={`y-${a.id}`} onClickCapture={() => rememberArtist({ name: a.name, href: `/world/youtube/${encodeURIComponent(a.id)}`, image: a.avatarUrl })}><WorldArtistCard artist={a} /></div>),
  ];

  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Search results" className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={cn("h-9 shrink-0 rounded-full px-4 text-sm font-medium transition", tab === t.id ? (t.id === "soundcloud" ? "bg-[#ff5500] text-white" : "bg-fg text-bg") : "bg-white/[0.06] text-fg/80 hover:bg-white/10")}>
            {t.label}{t.count != null && <span className="ml-1.5 opacity-60">{t.count}</span>}
          </button>
        ))}
      </div>

      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Suggestions">
          <Sparkles className="size-3.5 text-muted" aria-hidden />
          {suggestions.map((s) => <Link key={s} href={`/search?q=${encodeURIComponent(s)}${tab === "all" ? "" : `&tab=${tab}`}`} className="rounded-full bg-white/[0.05] px-3 py-1 text-xs font-medium text-fg/80 ring-1 ring-line transition hover:bg-white/10 hover:text-fg">{s}</Link>)}
        </div>
      )}

      {nothing && tab === "all" && <Empty icon={<SearchIcon className="size-5" />} title={`No results for “${q}”`}>Check the spelling, or try a genre or mood like “phonk”, “reggaeton” or “focus”.</Empty>}
      {ytLimited && ["all", "tracks"].includes(tab) && <Notice tone="warn">Today&apos;s YouTube searches on this server are used up, so new YouTube songs can&apos;t be searched until tomorrow (Pacific time). Recent searches, charts, genre pages and artist pages still work.</Notice>}
      {yt.error && <Notice tone="warn">YouTube search failed: {yt.error instanceof Error ? yt.error.message : "try again in a moment"}.</Notice>}
      {catalog.error && <Notice tone="warn">OpenFy search failed: {catalog.error instanceof Error ? catalog.error.message : "try again"}.</Notice>}

      {tab === "all" && (
        <div className="space-y-10">
          {loadingSongs && !rows.length ? <Skeleton className="h-60" /> : ranked.length > 0 && (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
              <TopResult row={ranked[0]!} all={ranked} q={q} />
              <Section title="Songs" action={<button onClick={() => setTab("tracks")} className="shrink-0 text-xs font-semibold text-muted hover:text-fg">Show all</button>}>
                <TrackList tracks={ranked.slice(0, 5)} context={ctx} showAlbum={false} compact />
              </Section>
            </div>
          )}
          {artistCount > 0 && <Section title="Artists" action={<button onClick={() => setTab("artists")} className="shrink-0 text-xs font-semibold text-muted hover:text-fg">Show all</button>}><Shelf>{artistsBlock}</Shelf></Section>}
          {localHits.length > 0 && (
            <Section title="On this device" subtitle="Local files" action={<button onClick={() => setTab("local")} className="shrink-0 text-xs font-semibold text-muted hover:text-fg">Show all</button>}>
              <LocalTrackList tracks={localHits} limit={4} context={{ type: "local", label: `Local: “${q}”`, href: "/local" }} />
            </Section>
          )}
          {prov.soundcloud.search ? (
            !!scTracks.data?.tracks.length && (
              <section className="space-y-3">
                <div className="flex items-end justify-between gap-3"><div><p className="text-xs font-medium uppercase tracking-wider text-[#ff7a33]">SoundCloud</p><h2 className="text-xl font-bold tracking-tight sm:text-2xl">Underground & independent</h2></div><div className="flex items-center gap-2"><button onClick={() => setTab("soundcloud")} className="text-xs font-semibold text-muted hover:text-fg">Show all</button><PoweredBySoundCloud /></div></div>
                <SoundCloudTrackList tracks={scTracks.data.tracks.slice(0, 4)} context={{ type: "soundcloud-search", id: q, label: `“${q}” on SoundCloud`, href: `/soundcloud?q=${encodeURIComponent(q)}` }} />
              </section>
            )
          ) : isSettled && prov.ready && <SoundCloudSetup query={q} compact />}
          {(myPlaylists.length > 0 || !!catalog.data?.playlists.length || audiusPlaylists.length > 0) && (
            <Section title="Playlists" action={<button onClick={() => setTab("playlists")} className="shrink-0 text-xs font-semibold text-muted hover:text-fg">Show all</button>}>
              <Shelf>
                {myPlaylists.map((p) => <PlaylistCard key={`mine-${p.id}`} playlist={p} onPlay={() => void playPlaylist(p.id, p.title)} />)}
                {catalog.data?.playlists.filter((p) => !myPlaylists.some((m) => m.id === p.id)).map((p) => <PlaylistCard key={p.id} playlist={p} onPlay={() => void playPlaylist(p.id, p.title)} />)}
                {audiusPlaylists.map((p) => <WorldPlaylistCard key={p.id} playlist={p} />)}
              </Shelf>
            </Section>
          )}
          {(!!catalog.data?.albums.length || audiusAlbums.length > 0) && (
            <Section title="Albums"><Shelf>
              {catalog.data?.albums.map((a) => <AlbumCard key={a.id} album={a} onPlay={() => void playAlbum(a.id, a.title, a.slug)} />)}
              {audiusAlbums.map((p) => <WorldPlaylistCard key={p.id} playlist={p} />)}
            </Shelf></Section>
          )}
          {!!catalog.data?.users.length && <Section title="People"><Shelf>{catalog.data.users.map((u) => <MediaCard key={u.id} href={`/u/${u.username}`} cover={u.avatarUrl} title={u.displayName} subtitle={`@${u.username}`} round />)}</Shelf></Section>}
        </div>
      )}

      {tab === "tracks" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto" aria-label="Source">
              <Chip active={source === "all"} onClick={() => setSource("all")}>All sources</Chip>
              <Chip active={source === "youtube"} onClick={() => setSource("youtube")}>YouTube Music</Chip>
              <Chip active={source === "catalog"} onClick={() => setSource("catalog")}>OpenFy</Chip>
              {src.audius && <Chip active={source === "audius"} onClick={() => setSource("audius")}>Audius</Chip>}
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <select value={duration} onChange={(e) => setDuration(e.target.value as DurationFilter)} aria-label="Length" className="h-8 rounded-full bg-white/[0.06] px-3 text-xs font-semibold outline-none ring-1 ring-line focus:ring-accent [&>option]:bg-surface">
                {DURATION_FILTERS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value as ResultSort)} aria-label="Sort" className="h-8 rounded-full bg-white/[0.06] px-3 text-xs font-semibold outline-none ring-1 ring-line focus:ring-accent [&>option]:bg-surface">
                <option value="relevance">Best match</option>
                <option value="plays">Most played</option>
                <option value="title">Title A–Z</option>
                <option value="shortest">Shortest</option>
                <option value="longest">Longest</option>
              </select>
            </div>
          </div>
          {loadingSongs && !rows.length ? <Skeleton className="h-96" /> : ranked.length
            ? <><p className="text-xs text-muted">{ranked.length} song{ranked.length === 1 ? "" : "s"}{source === "all" ? ` from ${[ytTracks.length && "YouTube Music", catalog.data?.tracks.length && "OpenFy", audius.data?.tracks.length && "Audius"].filter(Boolean).join(", ") || "OpenFy"}` : ""}</p><TrackList tracks={ranked} context={ctx} showAlbum={false} /></>
            : isSettled && <Empty icon={<Music2 className="size-5" />} title="No songs match">Try another source or length, or check the spelling.</Empty>}
          {localHits.length > 0 && <Notice>{localHits.length} matching song{localHits.length === 1 ? "" : "s"} on this device: <button className="font-semibold text-fg underline" onClick={() => setTab("local")}>show local files</button>.</Notice>}
        </div>
      )}

      {tab === "artists" && (
        artistCount ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{artistsBlock}</div>
          : (catalog.isLoading || !isSettled || yt.isLoading) ? <Skeleton className="h-56" /> : <Empty title={`No artists named “${q}”`} />
      )}

      {tab === "albums" && (
        (catalog.data?.albums.length || audiusAlbums.length) ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {catalog.data?.albums.map((a) => <AlbumCard key={a.id} album={a} onPlay={() => void playAlbum(a.id, a.title, a.slug)} />)}
            {audiusAlbums.map((p) => <WorldPlaylistCard key={p.id} playlist={p} />)}
          </div>
        ) : catalog.isLoading ? <Skeleton className="h-56" /> : <Empty title={`No albums for “${q}”`}>{src.audius ? "Albums come from OpenFy's artists and Audius." : "Albums come from OpenFy's artists (and Audius, which you can switch on in Settings)."}</Empty>
      )}

      {tab === "playlists" && (
        (myPlaylists.length || catalog.data?.playlists.length || audiusPlaylists.length) ? (
          <div className="space-y-8">
            {myPlaylists.length > 0 && <Section title="Your playlists"><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{myPlaylists.map((p) => <PlaylistCard key={p.id} playlist={p} onPlay={() => void playPlaylist(p.id, p.title)} />)}</div></Section>}
            {(!!catalog.data?.playlists.length || audiusPlaylists.length > 0) && <Section title="Public playlists"><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {catalog.data?.playlists.filter((p) => !myPlaylists.some((m) => m.id === p.id)).map((p) => <PlaylistCard key={p.id} playlist={p} onPlay={() => void playPlaylist(p.id, p.title)} />)}
              {audiusPlaylists.map((p) => <WorldPlaylistCard key={p.id} playlist={p} />)}
            </div></Section>}
          </div>
        ) : catalog.isLoading ? <Skeleton className="h-56" /> : <Empty title={`No playlists for “${q}”`} />
      )}

      {tab === "local" && (
        local === null ? <Skeleton className="h-56" /> : !local.length
          ? <Empty icon={<HardDrive className="size-5" />} title="No local files yet" action={<Link href="/local" className="inline-flex h-9 items-center rounded-full bg-fg px-4 text-sm font-semibold text-bg">Add music from this device</Link>}>Import MP3, FLAC, WAV, M4A, AAC or OGG files; they stay on this device.</Empty>
          : localHits.length ? <LocalTrackList tracks={localHits} context={{ type: "local", label: `Local: “${q}”`, href: "/local" }} /> : <Empty icon={<HardDrive className="size-5" />} title={`Nothing on this device matches “${q}”`}>Searched {local.length} local song{local.length === 1 ? "" : "s"} by title, artist, album, genre and file name.</Empty>
      )}

      {tab === "soundcloud" && (
        !prov.ready ? <Skeleton className="h-40" /> : !prov.soundcloud.search ? <SoundCloudSetup query={q} /> : !me ? <Empty title="Sign in to search SoundCloud" /> : (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted">From SoundCloud&apos;s official API · SoundCloud songs play in a queue of their own</p><PoweredBySoundCloud /></div>
            {scTracks.error && <Notice tone="warn">{scTracks.error instanceof Error ? scTracks.error.message : "SoundCloud search failed."}</Notice>}
            {!isSettled || (scTracks.isLoading && !scTracks.data) ? <Skeleton className="h-72" /> : scTracks.data?.tracks.length
              ? <SoundCloudTrackList tracks={scTracks.data.tracks} context={{ type: "soundcloud-search", id: q, label: `“${q}” on SoundCloud`, href: `/soundcloud?q=${encodeURIComponent(q)}` }} />
              : !scTracks.error && <Empty title={`Nothing on SoundCloud for “${q}”`} />}
            {!!scUsers.data?.users.length && <Section title="Creators"><Shelf>{scUsers.data.users.map((u) => <SoundCloudCreatorCard key={u.urn} user={u} />)}</Shelf></Section>}
            {!!scLists.data?.playlists.length && <Section title="Playlists"><Shelf>{scLists.data.playlists.map((p) => <SoundCloudPlaylistCard key={p.urn} playlist={p} />)}</Shelf></Section>}
            <Link href={`/soundcloud?q=${encodeURIComponent(q)}`} className="inline-flex text-sm font-semibold text-[#ff7a33] hover:underline">More on the SoundCloud page →</Link>
          </div>
        )
      )}

      {tab === "people" && (
        catalog.data?.users.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{catalog.data.users.map((u) => <MediaCard key={u.id} href={`/u/${u.username}`} cover={u.avatarUrl} title={u.displayName} subtitle={`@${u.username}`} round />)}</div>
          : catalog.isLoading ? <Skeleton className="h-56" /> : <Empty title={`Nobody named “${q}”`}>Only public profiles show up in search.</Empty>
      )}
    </div>
  );
}

/** The best match across sources, big. */
function TopResult({ row, all, q }: { row: Row; all: Row[]; q: string }) {
  const playTracks = usePlayer((s) => s.playTracks);
  const v = rowView(row);
  const cover = row.kind === "world" ? row.artworkUrl : row.coverUrl;
  const sourceLabel = row.kind === "world" ? (row.provider === "youtube" ? "YouTube Music" : "Audius") : "OpenFy";
  const play = () => playTracks(all.map((r) => (r.kind === "world" ? fromWorld(r) : fromDTO(r))), 0, { type: "search", id: q, label: `“${q}”`, href: `/search?q=${encodeURIComponent(q)}` });
  return (
    <Section title="Top result">
      <button onClick={play} className="hairline group relative isolate flex w-full flex-col gap-4 overflow-hidden rounded-2xl bg-card p-5 text-left transition hover:bg-elevated">
        <Cover src={cover} alt="" className="absolute inset-0 -z-10 size-full scale-150 opacity-25 blur-3xl transition group-hover:opacity-35" rounded="" />
        <Cover src={cover} alt="" className="size-24 shadow-xl shadow-black/40" rounded="rounded-xl" />
        <span className="min-w-0">
          <span className="block truncate text-2xl font-bold">{v.title}</span>
          <span className="text-sm text-muted">Song · {v.artist} · {sourceLabel}</span>
        </span>
        <span aria-hidden className="absolute bottom-5 right-5 grid size-12 translate-y-2 place-items-center rounded-full bg-accent text-accent-fg opacity-0 shadow-lg transition group-hover:translate-y-0 group-hover:opacity-100"><Play className="size-5 translate-x-[1px] fill-current" /></span>
      </button>
    </Section>
  );
}

function SearchPageInner() {
  const q = useSearchParams().get("q")?.trim() ?? "";
  return (
    <div className="space-y-6 pt-2">
      <form role="search" className="relative sm:hidden" onSubmit={(e) => e.preventDefault()}>
        <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          defaultValue={q}
          onChange={(e) => history.replaceState(null, "", `/search?q=${encodeURIComponent(e.target.value)}`)}
          onKeyDown={(e) => e.key === "Enter" && (location.href = `/search?q=${encodeURIComponent((e.target as HTMLInputElement).value)}`)}
          placeholder="What do you want to hear?"
          aria-label="Search"
          className="h-12 w-full rounded-2xl bg-white/[0.08] pl-10 pr-4 text-base outline-none ring-1 ring-line focus:ring-accent"
        />
      </form>
      {q ? <Results q={q} /> : <Landing />}
    </div>
  );
}

export default function SearchPage() {
  return <Suspense><SearchPageInner /></Suspense>;
}
