"use client";
// SPDX-License-Identifier: AGPL-3.0-only

import { worldArtistHref, type AlbumDTO, type PlaylistDTO, type TrackDTO, type WorldArtistDTO, type WorldPlaylistDTO, type WorldTrackDTO } from "@openfy/shared";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Compass, Dna, Globe2, Pause, Play, Radio, Swords, Users } from "lucide-react";
import Link from "next/link";
import { AlbumCard, MediaCard, PlaylistCard, QuickTile, TrackList } from "@/components/music";
import { ForYouHome } from "@/components/for-you";
import { TastePicker } from "@/components/taste-picker";
import { ContinueListening, GenreDiscovery, RecentActivity, RecentlyPlayed, SoundCloudDiscoveries, StartHere, type RecentItem } from "@/components/home";
import { Footer, LogoMark } from "@/components/shell";
import { Cover, ErrorState, Section, Shelf, Skeleton } from "@/components/ui";
import { playWorldPlaylist, usePlayWorld, WorldArtistCard, WorldCharts, WorldPlaylistCard, WorldTrackCard, WorldTrackList, type WorldChart } from "@/components/world";
import { useApi } from "@/lib/api";
import { playAlbum, playPlaylist } from "@/lib/actions";
import { usePlayer } from "@/lib/player";
import { useMe } from "@/lib/session";
import { useSources } from "@/lib/sources";

interface Home {
  greeting: string;
  recent: TrackDTO[];
  forYou: TrackDTO[];
  forYouReasons: Record<string, string[]>;
  trending: TrackDTO[];
  newReleases: AlbumDTO[];
  editorial: PlaylistDTO[];
  yourPlaylists: PlaylistDTO[];
}

interface WorldHome { trending: WorldTrackDTO[]; underground: WorldTrackDTO[]; playlists: WorldPlaylistDTO[]; artists: WorldArtistDTO[]; youtubeChart: WorldTrackDTO[] | null; charts: WorldChart[]; audius: boolean }

const visitorRegion = () => {
  try { return new Intl.Locale(navigator.language).maximize().region ?? "US"; } catch { return "US"; }
};
const regionName = (r: string) => {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(r) ?? r; } catch { return r; }
};

/** Big animated banner for the #1 track on the world chart. */
function Spotlight({ list, label, ctx }: { list: WorldTrackDTO[]; label: string; ctx: { type: string; id: string; label: string; href: string } }) {
  const { isPlaying, play } = usePlayWorld();
  const t = list[0];
  if (!t) return null;
  return (
    <motion.section
      initial={{ opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", bounce: 0.25, duration: 0.7 }}
      className="hairline group relative isolate overflow-hidden rounded-3xl"
    >
      <Cover src={t.artworkUrl} alt="" className="absolute inset-0 -z-20 size-full scale-125 animate-drift opacity-60 blur-2xl" rounded="" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-surface via-surface/70 to-transparent" />
      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-7">
        <motion.div whileHover={{ rotate: -2, scale: 1.03 }} transition={{ type: "spring", bounce: 0.5 }} className="shrink-0">
          <Cover src={t.artworkUrl} alt={t.title} className="size-36 shadow-2xl shadow-black/60 sm:size-44" rounded="rounded-2xl" priority />
        </motion.div>
        <div className="min-w-0 space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-accent"><Globe2 className="size-3.5" />{label}</p>
          <h2 className="line-clamp-2 text-2xl font-black tracking-tight sm:text-4xl">{t.title}</h2>
          <p className="text-sm text-muted">{worldArtistHref(t) ? <Link href={worldArtistHref(t)!} className="hover:text-fg hover:underline">{t.artist}</Link> : t.artist}{t.genre ? ` · ${t.genre}` : ""}</p>
          <div className="flex flex-wrap gap-2 pt-2">
            <button onClick={() => play(list, 0, ctx)} className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-fg shadow-lg shadow-accent/30 transition hover:scale-[1.03] active:scale-95">
              {isPlaying(t) ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current" />}{isPlaying(t) ? "Pause" : "Play the chart"}
            </button>
            <Link href="/world" className="inline-flex h-11 items-center rounded-full px-5 text-sm font-semibold text-fg ring-1 ring-white/15 transition hover:bg-white/5">Explore the world catalog</Link>
          </div>
        </div>
      </div>
    </motion.section>
  );
}

function FollowedShelf() {
  const { me } = useMe();
  const src = useSources();
  const { data } = useApi<{ items: WorldTrackDTO[] }>(me && src.ready ? `world/new?${src.param}` : null);
  if (!data?.items.length) return null;
  return (
    <Section title="New from artists you follow" href="/world">
      <Shelf>{data.items.map((t, i) => <WorldTrackCard key={t.id} list={data.items} index={i} context={{ type: "world-new", id: "follows", label: "New from artists you follow", href: "/world" }} />)}</Shelf>
    </Section>
  );
}

const today = () => {
  try { return new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long" }).format(new Date()); } catch { return ""; }
};

export default function HomePage() {
  const { me } = useMe();
  const { data, error, mutate } = useApi<Home>("home");
  const { data: recent } = useApi<{ items: RecentItem[] }>(me ? "history/recent?limit=24" : null);
  const [region, setRegion] = useState<string | null>(null);
  useEffect(() => setRegion(visitorRegion()), []);
  const src = useSources();
  const { data: world } = useApi<WorldHome>(region && src.ready ? `world/home?region=${region}&${src.param}` : null);
  // YouTube Music's chart leads when the server has a YouTube key; Audius otherwise.
  const yt = world?.youtubeChart?.length ? world.youtubeChart : null;
  const top = yt ?? world?.trending ?? [];
  const topCtx = yt
    ? { type: "world-chart", id: `youtube:${region}`, label: `Top songs · ${regionName(region!)}`, href: "/world" }
    : { type: "world-chart", id: "trending", label: "Trending worldwide", href: "/world" };
  const playDTOs = usePlayer((s) => s.playDTOs);

  if (error) return <div className="pt-6"><ErrorState error={error} retry={() => mutate()} /></div>;
  const quick = data ? [...data.yourPlaylists.slice(0, 4), ...data.editorial].slice(0, 6) : [];
  const worldQuick = world ? world.playlists.slice(0, Math.max(0, 6 - quick.length)) : [];

  return (
    <div className="space-y-10 pt-2">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted" suppressHydrationWarning>{today()}</p>
            <h1 className="text-3xl font-black tracking-tight sm:text-5xl">{data ? `${data.greeting}${me ? `, ${me.displayName.split(" ")[0]}` : ""}` : " "}</h1>
          </div>
          <div className="w-full xl:max-w-md"><ContinueListening /></div>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {!data && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-16" />)}
          {quick.map((p) => <QuickTile key={p.id} href={`/playlist/${p.id}`} cover={p.coverUrl} title={p.title} onPlay={() => void playPlaylist(p.id, p.title)} />)}
          {worldQuick.map((p) => <QuickTile key={p.id} href={`/world/playlist/${p.id}`} cover={p.artworkUrl} title={p.name} onPlay={() => void playWorldPlaylist(p.id, p.name)} />)}
        </div>
      </motion.div>

      {!me && (
        <div className="hairline relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-accent/25 via-card to-card p-6 sm:p-8">
          <motion.div
            aria-hidden
            className="absolute -right-10 top-1/2 -z-10 hidden -translate-y-1/2 md:block lg:right-16"
            initial={{ opacity: 0, scale: 0.8, rotate: -20 }}
            animate={{ opacity: 1, scale: 1, rotate: 0, y: [0, -10, 0] }}
            transition={{ opacity: { duration: 0.6 }, scale: { type: "spring", bounce: 0.4, duration: 0.9 }, rotate: { type: "spring", bounce: 0.4, duration: 0.9 }, y: { duration: 5, repeat: Infinity, ease: "easeInOut" } }}
          >
            <div className="absolute inset-0 rounded-full bg-[#A973FC] opacity-40 blur-3xl" />
            <LogoMark gid="ofy-hero-mark" live className="relative size-56 drop-shadow-2xl" />
          </motion.div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Welcome to OpenFy</p>
          <h2 className="mt-2 max-w-xl text-2xl font-black sm:text-3xl">Music belongs to everyone. So does the platform.</h2>
          <p className="mt-2 max-w-xl text-sm text-muted">The songs everyone is listening to on YouTube Music{src.audius ? ", millions more from independent artists" : ""} and your own files, in one free, open-source player. Create a free account for playlists, stats, your Musical DNA and listening rooms.</p>
          <div className="mt-5 flex gap-2">
            <Link href="/register" className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-semibold text-bg">Get started</Link>
            <Link href="/world" className="inline-flex h-10 items-center rounded-full px-5 text-sm font-semibold text-fg hover:bg-white/5">Explore first</Link>
          </div>
        </div>
      )}

      {me && recent && recent.items.length < 5 && !me.settings.favoriteGenres?.length && (
        <section className="hairline relative isolate overflow-hidden rounded-3xl bg-card p-5 sm:p-7">
          <div aria-hidden className="aurora absolute inset-0 -z-10 opacity-80" />
          <TastePicker />
        </section>
      )}
      {world ? <Spotlight list={top} ctx={topCtx} label={yt ? `#1 in ${regionName(region!)} on YouTube Music` : "#1 worldwide this week"} /> : <Skeleton className="h-56 rounded-3xl" />}

      {me && region && <ForYouHome region={region} />}

      <RecentlyPlayed />
      <StartHere empty={!!me && !!recent && !recent.items.length} />

      <FollowedShelf />

      {top.length > 1 && (
        <Section title={yt ? "Top songs" : "Trending worldwide"} subtitle={yt ? `YouTube Music · ${regionName(region!)}` : "World catalog"} href="/world">
          <div className="@container"><div className="grid gap-x-6 @3xl:grid-cols-2">
            <WorldTrackList tracks={top.slice(1, 6)} numbered startAt={1} all={top} context={topCtx} />
            <div className="hidden @3xl:block"><WorldTrackList tracks={top.slice(6, 11)} numbered startAt={6} all={top} context={topCtx} /></div>
          </div></div>
        </Section>
      )}

      <GenreDiscovery />

      {world && world.charts.length > 0 && <WorldCharts charts={world.charts.slice(0, 3)} />}

      {yt && world && world.audius && world.trending.length > 0 && (
        <Section title="Independent artists" subtitle="Trending on Audius" href="/world/genre/all">
          <Shelf>{world.trending.slice(0, 20).map((t, i) => <WorldTrackCard key={t.id} list={world.trending} index={i} context={{ type: "world-chart", id: "trending", label: "Trending on Audius", href: "/world" }} />)}</Shelf>
        </Section>
      )}

      {(!data || data.forYou.length > 0) && <Section title={me ? "Picked from the OpenFy catalog" : "Popular on OpenFy"} subtitle={me ? "OpenFy Discover" : undefined} href="/ai">
        <Shelf>
          {!data && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-56 w-44 shrink-0" />)}
          {data?.forYou.map((t, i) => (
            <MediaCard
              key={t.id}
              href={t.album ? `/album/${t.album.slug}` : `/artist/${t.artist.slug}`}
              cover={t.coverUrl}
              title={t.title}
              subtitle={<>{t.artist.name}{data.forYouReasons[t.id]?.[0] && <span className="block text-accent/90">{data.forYouReasons[t.id]![0]}</span>}</>}
              onPlay={() => playDTOs(data.forYou, i, { type: "discover", label: "Made for you", href: "/ai" })}
            />
          ))}
        </Shelf>
      </Section>}

      {world?.audius && world.underground.length > 0 ? (
        <Section title="Underground discoveries" subtitle="Rising on Audius" href="/discover">
          <Shelf>{world.underground.map((t, i) => <WorldTrackCard key={t.id} list={world.underground} index={i} context={{ type: "world-chart", id: "underground", label: "Underground discoveries", href: "/discover" }} />)}</Shelf>
        </Section>
      ) : (
        <Link href="/discover" className="hairline group relative isolate flex items-center gap-4 overflow-hidden rounded-2xl bg-card p-5 transition hover:bg-elevated">
          <span aria-hidden className="aurora absolute inset-0 -z-10 opacity-70" />
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent text-accent-fg"><Compass className="size-6" /></span>
          <span className="min-w-0 flex-1"><span className="block font-semibold">Underground discoveries</span><span className="block text-sm text-muted">Phonk, techno, Brazilian funk, hardtekk, remixes and DJ sets — scene by scene.</span></span>
          <span className="hidden text-sm font-semibold text-accent group-hover:underline sm:inline">Discover</span>
        </Link>
      )}

      <SoundCloudDiscoveries />

      {!!world?.playlists.length && <Section title="Popular playlists" subtitle="Audius"><Shelf>{world.playlists.map((p) => <WorldPlaylistCard key={p.id} playlist={p} />)}</Shelf></Section>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { href: "/ai#dna", icon: Dna, title: "Your Musical DNA", text: "See the shape of your taste." },
          { href: "/radio", icon: Radio, title: "OpenFy Radio", text: "Endless stations from any seed." },
          { href: "/community#rooms", icon: Users, title: "Listening Rooms", text: "Press play together, in sync." },
          { href: "/community#battles", icon: Swords, title: "Track Battles", text: "Two songs enter. You decide." },
        ].map(({ href, icon: Icon, title, text }) => (
          <Link key={href} href={href} className="hairline group flex items-center gap-4 rounded-2xl bg-card p-4 transition hover:-translate-y-0.5 hover:bg-elevated">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent transition group-hover:bg-accent group-hover:text-accent-fg"><Icon className="size-5" /></span>
            <span><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-muted">{text}</span></span>
          </Link>
        ))}
      </div>

      {!!world?.artists.length && <Section title="Featured creators" subtitle="Independent artists on Audius" href="/world"><Shelf>{world.artists.map((a) => <WorldArtistCard key={a.id} artist={a} />)}</Shelf></Section>}

      <RecentActivity />

      {!!data && (data.trending.length > 0 || data.editorial.length > 0) && (
        <div className="@container"><div className="grid grid-cols-1 gap-10 @4xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          {data.trending.length > 0 && <Section title="Trending on OpenFy" href="/explore">
            <TrackList tracks={data.trending.slice(0, 6)} context={{ type: "trending", label: "Trending on OpenFy", href: "/explore" }} showAlbum={false} compact />
          </Section>}
          {data.editorial.length > 0 && <Section title="From the editors">
            <div className="grid grid-cols-2 gap-1">
              {data.editorial.slice(0, 4).map((p) => <PlaylistCard key={p.id} playlist={p} onPlay={() => void playPlaylist(p.id, p.title)} />)}
            </div>
          </Section>}
        </div></div>
      )}

      {!!data?.newReleases.length && <Section title="Featured albums" subtitle="New on OpenFy" href="/explore">
        <Shelf>
          {data.newReleases.map((a) => <AlbumCard key={a.id} album={a} onPlay={() => void playAlbum(a.id, a.title, a.slug)} />)}
        </Shelf>
      </Section>}



      {!!data?.yourPlaylists.length && (
        <Section title="Your playlists" href="/playlists">
          <Shelf>{data.yourPlaylists.map((p) => <PlaylistCard key={p.id} playlist={p} onPlay={() => void playPlaylist(p.id, p.title)} />)}</Shelf>
        </Section>
      )}
      <Footer />
    </div>
  );
}
