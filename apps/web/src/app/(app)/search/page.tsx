"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import type { AlbumDTO, ArtistDTO, PlaylistDTO, PublicUserDTO, TrackDTO, WorldTrackDTO } from "@openfy/shared";
import { Clock, Search as SearchIcon, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlbumCard, ArtistCard, MediaCard, PlaylistCard, TrackList } from "@/components/music";
import { Cover, Empty, Section, Shelf, Skeleton, Tabs } from "@/components/ui";
import { WorldTrackList } from "@/components/world";
import { playAlbum, playPlaylist } from "@/lib/actions";
import { useApi } from "@/lib/api";
import { usePlayer } from "@/lib/player";
import { useSources } from "@/lib/sources";

interface Results { tracks: TrackDTO[]; artists: ArtistDTO[]; albums: AlbumDTO[]; playlists: PlaylistDTO[]; users: PublicUserDTO[] }
type Tab = "all" | "tracks" | "artists" | "albums" | "playlists" | "users";

const RECENT_KEY = "openfy:recent-searches";
function readRecent(): string[] {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 12) : []; } catch { return []; }
}
function writeRecent(list: string[]) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 12))); } catch { /* storage unavailable */ }
}
/** Recent searches live only on this device. */
function rememberSearch(q: string) {
  const v = q.trim();
  if (v.length < 2) return;
  writeRecent([v, ...readRecent().filter((x) => x.toLowerCase() !== v.toLowerCase())]);
}

function RecentSearches() {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => setList(readRecent()), []);
  if (!list.length) return null;
  const remove = (x: string) => { const next = list.filter((y) => y !== x); writeRecent(next); setList(next); };
  return (
    <Section title="Recent searches" action={<button onClick={() => { writeRecent([]); setList([]); }} className="text-xs font-semibold text-muted hover:text-fg">Clear</button>}>
      <div className="flex flex-wrap gap-2">
        {list.map((x) => (
          <span key={x} className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] py-1 pl-3 pr-1 text-sm">
            <Link href={`/search?q=${encodeURIComponent(x)}`} className="flex items-center gap-1.5 hover:text-accent"><Clock className="size-3.5 text-muted" />{x}</Link>
            <button onClick={() => remove(x)} aria-label={`Remove “${x}” from recent searches`} className="grid size-6 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-fg"><X className="size-3.5" /></button>
          </span>
        ))}
      </div>
    </Section>
  );
}

function useSettled<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

function Browse() {
  const { data } = useApi<{ genres: { slug: string; name: string; hue: number; trackCount: number }[]; moods: { slug: string; name: string; hue: number }[] }>("explore");
  return (
    <div className="space-y-8">
      <Section title="Browse genres">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {!data && Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-28" />)}
          {data?.genres.map((g) => (
            <Link key={g.slug} href={`/explore/genre/${g.slug}`} className="group relative h-28 overflow-hidden rounded-2xl p-4 text-snow transition hover:scale-[1.02]" style={{ background: `linear-gradient(135deg, hsl(${g.hue} 70% 45%), hsl(${(g.hue + 40) % 360} 70% 22%))` }}>
              <span className="text-lg font-bold">{g.name}</span>
              <span className="absolute bottom-3 left-4 text-xs text-snow/70">{g.trackCount} tracks</span>
              <Cover src={`/api/v1/art/genre/${g.slug}?hue=${g.hue}`} alt="" className="absolute -bottom-3 -right-3 size-20 rotate-[20deg] shadow-xl transition group-hover:rotate-[10deg]" rounded="rounded-lg" />
            </Link>
          ))}
        </div>
      </Section>
      <Section title="Moods">
        <div className="flex flex-wrap gap-2">
          {data?.moods.map((m) => (
            <Link key={m.slug} href={`/explore/mood/${m.slug}`} className="h-10 rounded-full px-5 text-sm font-semibold leading-10 text-snow transition hover:brightness-125" style={{ background: `hsl(${m.hue} 60% 30% / .6)` }}>{m.name}</Link>
          ))}
        </div>
      </Section>
    </div>
  );
}

function SearchResults() {
  const q = useSearchParams().get("q")?.trim() ?? "";
  const [tab, setTab] = useState<Tab>("all");
  const { data, isLoading } = useApi<Results>(q ? `search?q=${encodeURIComponent(q)}&type=${tab}` : null);
  const playDTOs = usePlayer((s) => s.playDTOs);
  // The world catalog is searched alongside, on the "All" tab: YouTube Music (about 100 searches a
  // day for the whole server) only once the query has settled; Audius, when the listener has it
  // on, live while typing (it has no daily limit).
  const src = useSources();
  const settled = useSettled(q, 1200);
  const world = useApi<{ tracks: WorldTrackDTO[] }>(src.audius && q.length >= 2 && tab === "all" ? `world/search?q=${encodeURIComponent(q)}&youtube=0&audius=1` : null);
  const yt = useApi<{ youtube: WorldTrackDTO[] | null; youtubeAvailable: boolean }>(settled.length >= 3 && settled === q && tab === "all" ? `world/search?q=${encodeURIComponent(settled)}&audius=0` : null);
  const ytLimited = settled === q && !!yt.data && !yt.data.youtube?.length && !yt.data.youtubeAvailable;
  useEffect(() => { if (settled === q) rememberSearch(settled); }, [settled, q]);
  const ytTracks = settled === q ? yt.data?.youtube?.slice(0, 8) ?? [] : [];
  const worldTracks = world.data?.tracks.slice(0, 6) ?? [];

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
      {!q ? <><RecentSearches /><Browse /></> : (
        <>
          <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: "all", label: "All" }, { id: "tracks", label: "Songs" }, { id: "artists", label: "Artists" }, { id: "albums", label: "Albums" }, { id: "playlists", label: "Playlists" }, { id: "users", label: "People" }]} />
          {isLoading && !data && <Skeleton className="h-64" />}
          {data && Object.values(data).every((v) => !v.length) && !worldTracks.length && !ytTracks.length && !world.isLoading && settled === q && !yt.isLoading && <Empty icon={<SearchIcon className="size-5" />} title={`No results for “${q}”`}>Check the spelling, or try a genre or mood like “synthwave” or “focus”.</Empty>}
          {tab === "all" && ytLimited && <p className="rounded-xl bg-white/[0.04] p-3 text-sm text-muted">Today&apos;s YouTube searches on this server are used up, so new YouTube songs can&apos;t be searched until tomorrow. Songs searched recently, charts, genres and artist pages still work.</p>}
          {tab === "all" && ytTracks.length > 0 && (
            <Section title="Songs" subtitle="YouTube Music" action={<Link href={`/world?q=${encodeURIComponent(q)}`} className="shrink-0 text-xs font-semibold text-muted hover:text-fg">Show all</Link>}>
              <WorldTrackList tracks={ytTracks} context={{ type: "world-search", id: `yt:${q}`, label: `“${q}”`, href: `/world?q=${encodeURIComponent(q)}` }} />
            </Section>
          )}
          {data && (
            <div className="space-y-10">
              {!!data.tracks.length && (tab === "all" || tab === "tracks") && (
                <Section title="On OpenFy">
                  {tab === "all" && data.tracks[0] && (
                    <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
                      <button onClick={() => playDTOs(data.tracks, 0, { type: "search", label: `Search: ${q}` })} className="hairline group flex flex-col gap-4 rounded-2xl bg-card p-5 text-left transition hover:bg-elevated">
                        <Cover src={data.tracks[0].coverUrl} alt="" className="size-24 shadow-xl" />
                        <span><span className="block text-2xl font-bold">{data.tracks[0].title}</span><span className="text-sm text-muted">Song · {data.tracks[0].artist.name}</span></span>
                      </button>
                      <TrackList tracks={data.tracks.slice(0, 4)} context={{ type: "search", label: `Search: ${q}` }} showAlbum={false} compact />
                    </div>
                  )}
                  {tab === "tracks" && <TrackList tracks={data.tracks} context={{ type: "search", label: `Search: ${q}` }} />}
                </Section>
              )}
              {!!data.artists.length && (tab === "all" || tab === "artists") && <Section title="Artists"><Shelf>{data.artists.map((a) => <ArtistCard key={a.id} artist={a} />)}</Shelf></Section>}
              {!!data.albums.length && (tab === "all" || tab === "albums") && <Section title="Albums"><Shelf>{data.albums.map((a) => <AlbumCard key={a.id} album={a} onPlay={() => void playAlbum(a.id, a.title, a.slug)} />)}</Shelf></Section>}
              {!!data.playlists.length && (tab === "all" || tab === "playlists") && <Section title="Playlists"><Shelf>{data.playlists.map((p) => <PlaylistCard key={p.id} playlist={p} onPlay={() => void playPlaylist(p.id, p.title)} />)}</Shelf></Section>}
              {worldTracks.length > 0 && (
                <Section title="From independent artists" subtitle="Audius" action={<Link href={`/world?q=${encodeURIComponent(q)}`} className="shrink-0 text-xs font-semibold text-muted hover:text-fg">Show all</Link>}>
                  <WorldTrackList tracks={worldTracks} context={{ type: "world-search", id: q, label: `“${q}”`, href: `/world?q=${encodeURIComponent(q)}` }} />
                </Section>
              )}
              {!!data.users.length && (tab === "all" || tab === "users") && <Section title="People"><Shelf>{data.users.map((u) => <MediaCard key={u.id} href={`/u/${u.username}`} cover={u.avatarUrl} title={u.displayName} subtitle={`@${u.username}`} round />)}</Shelf></Section>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function SearchPage() {
  return <Suspense><SearchResults /></Suspense>;
}
