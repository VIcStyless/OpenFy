"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// World catalog: YouTube Music (official Data API + embedded player) — charts for the visitor's
// country and others, genre pages and search — plus, when the listener switches it on, Audius
// (open network of independent artists, full streams). Search with ?q=.

import { WORLD_GENRES, YOUTUBE_GENRES, genreSlug, type WorldArtistDTO, type WorldPlaylistDTO, type WorldTrackDTO } from "@openfy/shared";
import { Globe2, Info, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { PlayAll, WorldArtistCard, WorldCharts, WorldPlaylistCard, WorldTrackCard, WorldTrackList, type WorldChart } from "@/components/world";
import { Button, Empty, ErrorState, PageHeader, Section, Shelf, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useMe } from "@/lib/session";
import { useSources } from "@/lib/sources";

interface Home { trending: WorldTrackDTO[]; underground: WorldTrackDTO[]; playlists: WorldPlaylistDTO[]; artists: WorldArtistDTO[]; youtubeChart: WorldTrackDTO[] | null; charts: WorldChart[]; audius: boolean }
interface Results { tracks: WorldTrackDTO[]; artists: WorldArtistDTO[]; playlists: WorldPlaylistDTO[]; youtube: WorldTrackDTO[] | null; youtubeAvailable: boolean }

const region = () => {
  try { return new Intl.Locale(navigator.language).maximize().region ?? "US"; } catch { return "US"; }
};

/** YouTube Music genres, plus the Audius genres YouTube doesn't have when Audius is on. */
function GenreChips() {
  const src = useSources();
  const yt = src.youtube ? YOUTUBE_GENRES.map((g) => ({ slug: g.slug, name: g.name })) : [];
  const au = src.audius ? WORLD_GENRES.map((g) => ({ slug: genreSlug(g), name: g as string })).filter((g) => !yt.some((y) => y.slug === g.slug)) : [];
  const chips = [...yt, ...au];
  if (!src.ready || !chips.length) return null;
  return (
    <nav aria-label="Genres" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6">
      {chips.map((g, i) => (
        <Link key={g.slug} href={`/world/genre/${g.slug}`} className="shrink-0 animate-rise rounded-full bg-white/[0.07] px-4 py-2 text-sm font-medium transition hover:bg-white/[0.14]" style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}>
          {g.name}
        </Link>
      ))}
    </nav>
  );
}

function FromFollowed() {
  const { me } = useMe();
  const src = useSources();
  const { data } = useApi<{ items: WorldTrackDTO[] }>(me && src.ready ? `world/new?${src.param}` : null);
  if (!data?.items.length) return null;
  return (
    <Section title="New from artists you follow">
      <Shelf>{data.items.map((t, i) => <WorldTrackCard key={t.id} list={data.items} index={i} context={{ type: "world-new", id: "follows", label: "New from artists you follow", href: "/world" }} />)}</Shelf>
    </Section>
  );
}

const regionName = (r: string) => {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(r) ?? r; } catch { return r; }
};

/** YouTube Music's most popular songs in the visitor's country: top 10 list + the rest as cards. */
function TopSongs({ list, region: r }: { list: WorldTrackDTO[]; region: string }) {
  const ctx = { type: "world-chart", id: `youtube:${r}`, label: `Top songs · ${regionName(r)}`, href: "/world" };
  return (
    <>
      <Section title="Top songs" subtitle={`YouTube Music · ${regionName(r)}`} action={<PlayAll tracks={list} context={ctx} className="!size-11" />}>
        <div className="@container"><div className="grid gap-x-6 @3xl:grid-cols-2">
          <WorldTrackList tracks={list.slice(0, 5)} numbered context={ctx} all={list} />
          <WorldTrackList tracks={list.slice(5, 10)} numbered startAt={5} context={ctx} all={list} />
        </div></div>
      </Section>
      {list.length > 10 && (
        <Section title="More hits" subtitle="YouTube Music">
          <Shelf>{list.slice(10).map((t, i) => <WorldTrackCard key={t.id} list={list} index={i + 10} context={ctx} />)}</Shelf>
        </Section>
      )}
    </>
  );
}

function HomeView() {
  const [r, setR] = useState<string | null>(null);
  useEffect(() => setR(region()), []);
  const src = useSources();
  const { data, error, mutate } = useApi<Home>(r && src.ready ? `world/home?region=${r}&${src.param}` : null);
  if (error) return <ErrorState error={error} retry={() => void mutate()} />;
  if (!data) return <div className="space-y-8"><Skeleton className="h-56" /><Skeleton className="h-96" /></div>;
  const top = data.trending.slice(0, 20);
  const nothing = !data.youtubeChart?.length && !data.charts.length && !data.audius;
  return (
    <div className="space-y-10">
      <FromFollowed />
      {data.youtubeChart && data.youtubeChart.length > 0 && <TopSongs list={data.youtubeChart} region={r!} />}
      <WorldCharts charts={data.charts} />
      {nothing && <Empty icon={<Globe2 className="size-6" />} title="No charts right now">YouTube Music didn&apos;t answer. Try again in a moment.</Empty>}
      {data.audius && (
        <>
          <div className="flex items-center gap-3 pt-2">
            <span className="h-px flex-1 bg-line" />
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">Independent artists · Audius</span>
            <span className="h-px flex-1 bg-line" />
          </div>
          {top.length > 0 && (
            <Section title="Trending this week" subtitle="Audius charts" href="/world/genre/all" action={<div className="flex items-center gap-3"><Link href="/world/genre/all" className="text-xs font-semibold text-muted hover:text-fg">Show all</Link><PlayAll tracks={top} context={{ type: "world-chart", id: "trending", label: "Trending this week", href: "/world" }} className="!size-11" /></div>}>
              <WorldTrackList tracks={top} numbered showGenre context={{ type: "world-chart", id: "trending", label: "Trending this week", href: "/world" }} />
            </Section>
          )}
          {data.artists.length > 0 && <Section title="Artists to know"><Shelf>{data.artists.map((a) => <WorldArtistCard key={a.id} artist={a} />)}</Shelf></Section>}
          {data.playlists.length > 0 && <Section title="Trending playlists"><Shelf>{data.playlists.map((p) => <WorldPlaylistCard key={p.id} playlist={p} />)}</Shelf></Section>}
          {data.underground.length > 0 && (
            <Section title="Underground" subtitle="Rising artists">
              <Shelf>{data.underground.map((t, i) => <WorldTrackCard key={t.id} list={data.underground} index={i} context={{ type: "world-chart", id: "underground", label: "Underground trending", href: "/world" }} />)}</Shelf>
            </Section>
          )}
        </>
      )}
    </div>
  );
}

function ResultsView({ q }: { q: string }) {
  const src = useSources();
  const { data, error, isLoading } = useApi<Results>(src.ready ? `world/search?q=${encodeURIComponent(q)}&${src.param}` : null);
  if (error) return <ErrorState error={error} />;
  if (isLoading || !data) return <div className="space-y-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14" />)}</div>;
  const limited = !!data.youtube && !data.youtube.length && !data.youtubeAvailable;
  const empty = !data.tracks.length && !data.artists.length && !data.playlists.length && !data.youtube?.length;
  if (empty && limited) {
    return (
      <Empty icon={<Search className="size-6" />} title="Today's YouTube searches are used up">
        YouTube allows this server a limited number of searches per day. Songs you or others searched for recently still show up, and top songs, genres and artist pages keep working.{src.canToggle && !src.audius ? " Audius search (Settings → Music sources) has no daily limit." : ""}
      </Empty>
    );
  }
  if (empty) return <Empty icon={<Search className="size-6" />} title={`Nothing found for “${q}”`}>Try another spelling, an artist name or a genre.</Empty>;
  const ctx = { type: "world-search", id: q, label: `“${q}”`, href: `/world?q=${encodeURIComponent(q)}` };
  return (
    <div className="space-y-10">
      {data.youtube && data.youtube.length > 0 && <Section title="Songs" subtitle="YouTube Music"><WorldTrackList tracks={data.youtube} context={{ ...ctx, id: `yt:${q}` }} /></Section>}
      {limited && <p className="text-sm text-muted">YouTube search has reached today&apos;s limit on this server, so these results come from Audius only. Top songs and artist pages still work.</p>}
      {data.tracks.length > 0 && <Section title={data.youtube?.length ? "From independent artists" : "Songs"} subtitle="Audius"><WorldTrackList tracks={data.tracks} showGenre context={ctx} /></Section>}
      {data.artists.length > 0 && <Section title="Artists"><Shelf>{data.artists.map((a) => <WorldArtistCard key={a.id} artist={a} />)}</Shelf></Section>}
      {data.playlists.length > 0 && <Section title="Playlists & albums"><Shelf>{data.playlists.map((p) => <WorldPlaylistCard key={p.id} playlist={p} />)}</Shelf></Section>}
    </div>
  );
}

function WorldPage() {
  const params = useSearchParams();
  const router = useRouter();
  const src = useSources();
  const q = params.get("q")?.trim() ?? "";
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    router.push(v.length >= 2 ? `/world?q=${encodeURIComponent(v)}` : "/world");
  };

  return (
    <div className="space-y-8 pt-2">
      <PageHeader eyebrow="World catalog" title="Millions of songs">
        {src.audius
          ? "The songs everyone is listening to on YouTube Music, plus full tracks from independent artists on Audius. Everything plays in your OpenFy queue."
          : "The songs everyone is listening to on YouTube Music: charts from around the world, genres and search. Everything plays in your OpenFy queue."}
      </PageHeader>
      <form onSubmit={submit} role="search" className="glass hairline flex items-center gap-2 rounded-full py-1.5 pl-4 pr-1.5 focus-within:ring-2 focus-within:ring-accent/60">
        <Search className="size-4 shrink-0 text-muted" />
        <input
          name="world-q"
          aria-label="Search the world catalog"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={src.audius ? "Songs, artists, playlists…" : "Songs and artists…"}
          className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none placeholder:text-muted"
          autoComplete="off"
        />
        {q && <button type="button" aria-label="Clear search" onClick={() => router.push("/world")} className="grid size-8 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-fg"><X className="size-4" /></button>}
        <Button type="submit" variant="primary" size="sm">Search</Button>
      </form>
      <GenreChips />
      {q.length >= 2 ? <ResultsView q={q} /> : <HomeView />}
      <aside className="flex gap-3 rounded-2xl bg-white/[0.04] p-4 text-sm text-muted">
        <Info className="mt-0.5 size-4 shrink-0 text-accent" />
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 font-medium text-fg"><Globe2 className="size-4" />Where this music comes from</p>
          <p>
            <b className="text-fg">YouTube Music</b> songs come from YouTube&apos;s official Data API (charts, genres, search and artist pages) and play through YouTube&apos;s official player, controlled from OpenFy&apos;s player bar. YouTube requires its player to stay visible while a song plays, so it shows as a small video — at the bottom of the sidebar, above the player bar on phones, and in place of the cover art on Now Playing. YouTube doesn&apos;t allow apps to play its audio any other way, so the equalizer and visualizer don&apos;t apply to these songs. OpenFy never downloads or re-hosts anything.
          </p>
          {src.mode !== "off" && (
            <p>
              <b className="text-fg">Audius</b>{src.canToggle ? " (optional — Settings → Music sources)" : ""} is an open music network where artists upload their own music and allow it to be streamed by apps like OpenFy. Tracks stream straight from Audius to your browser, so the equalizer, crossfade and visualizer work. Paid or gated tracks aren&apos;t shown. Rights questions about a track go to <a className="text-accent hover:underline" href="https://audius.co" target="_blank" rel="noopener noreferrer">Audius</a>.
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<Skeleton className="mt-6 h-96" />}><WorldPage /></Suspense>;
}
