"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import type { AlbumDTO, ArtistDTO, PlaylistDTO, PublicUserDTO, TrackDTO, WorldTrackDTO } from "@openfy/shared";
import { Search as SearchIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AlbumCard, ArtistCard, MediaCard, PlaylistCard, TrackList } from "@/components/music";
import { Cover, Empty, Section, Shelf, Skeleton, Tabs } from "@/components/ui";
import { WorldTrackList } from "@/components/world";
import { playAlbum, playPlaylist } from "@/lib/actions";
import { useApi } from "@/lib/api";
import { usePlayer } from "@/lib/player";

interface Results { tracks: TrackDTO[]; artists: ArtistDTO[]; albums: AlbumDTO[]; playlists: PlaylistDTO[]; users: PublicUserDTO[] }
type Tab = "all" | "tracks" | "artists" | "albums" | "playlists" | "users";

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
  // The world catalog (Audius) is searched alongside, on the "All" tab.
  const world = useApi<{ tracks: WorldTrackDTO[]; youtube: WorldTrackDTO[] | null }>(q.length >= 2 && tab === "all" ? `world/search?q=${encodeURIComponent(q)}` : null);
  const ytTracks = world.data?.youtube?.slice(0, 8) ?? [];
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
      {!q ? <Browse /> : (
        <>
          <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: "all", label: "All" }, { id: "tracks", label: "Songs" }, { id: "artists", label: "Artists" }, { id: "albums", label: "Albums" }, { id: "playlists", label: "Playlists" }, { id: "users", label: "People" }]} />
          {isLoading && !data && <Skeleton className="h-64" />}
          {data && Object.values(data).every((v) => !v.length) && !worldTracks.length && !ytTracks.length && !world.isLoading && <Empty icon={<SearchIcon className="size-5" />} title={`No results for “${q}”`}>Check the spelling, or try a genre or mood like “synthwave” or “focus”.</Empty>}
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
