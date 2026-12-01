"use client";
// SPDX-License-Identifier: AGPL-3.0-only

import type { AlbumDTO, PlaylistDTO, TrackDTO } from "@openfy/shared";
import { motion } from "framer-motion";
import { Dna, Radio, Swords, Users } from "lucide-react";
import Link from "next/link";
import { AlbumCard, MediaCard, PlaylistCard, QuickTile, TrackList } from "@/components/music";
import { Footer, LogoMark } from "@/components/shell";
import { ErrorState, Section, Shelf, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { playAlbum, playPlaylist } from "@/lib/actions";
import { usePlayer } from "@/lib/player";
import { useMe } from "@/lib/session";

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

export default function HomePage() {
  const { me } = useMe();
  const { data, error, mutate } = useApi<Home>("home");
  const playDTOs = usePlayer((s) => s.playDTOs);

  if (error) return <div className="pt-6"><ErrorState error={error} retry={() => mutate()} /></div>;
  const quick = data ? [...data.yourPlaylists.slice(0, 4), ...data.editorial].slice(0, 6) : [];

  return (
    <div className="space-y-10 pt-2">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{data ? `${data.greeting}${me ? `, ${me.displayName.split(" ")[0]}` : ""}` : " "}</h1>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {!data && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-16" />)}
          {quick.map((p) => <QuickTile key={p.id} href={`/playlist/${p.id}`} cover={p.coverUrl} title={p.title} onPlay={() => void playPlaylist(p.id, p.title)} />)}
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
          <p className="mt-2 max-w-xl text-sm text-muted">Everything you hear here is openly licensed. Create a free account to get your Musical DNA, personal mixes and listening rooms.</p>
          <div className="mt-5 flex gap-2">
            <Link href="/register" className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-semibold text-bg">Get started</Link>
            <Link href="/explore" className="inline-flex h-10 items-center rounded-full px-5 text-sm font-semibold text-fg hover:bg-white/5">Explore first</Link>
          </div>
        </div>
      )}

      <Section title={me ? "Made for you" : "Popular right now"} subtitle={me ? "OpenFy Discover" : undefined} href="/ai">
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
      </Section>

      {!!data?.recent.length && (
        <Section title="Recently played" href="/library?tab=history">
          <Shelf>
            {data.recent.map((t, i) => (
              <MediaCard key={t.id} href={t.album ? `/album/${t.album.slug}` : `/artist/${t.artist.slug}`} cover={t.coverUrl} title={t.title} subtitle={t.artist.name} onPlay={() => playDTOs(data.recent, i, { type: "history", label: "Recently played" })} />
            ))}
          </Shelf>
        </Section>
      )}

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

      <div className="grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Section title="Trending this week" href="/explore">
          {data ? (
            data.trending.length ? <TrackList tracks={data.trending.slice(0, 6)} context={{ type: "trending", label: "Trending this week", href: "/explore" }} showAlbum={false} compact /> : <p className="text-sm text-muted">Not enough listening activity yet this week.</p>
          ) : <Skeleton className="h-72" />}
        </Section>
        <Section title="From the editors">
          <div className="grid grid-cols-2 gap-1">
            {data?.editorial.slice(0, 4).map((p) => <PlaylistCard key={p.id} playlist={p} onPlay={() => void playPlaylist(p.id, p.title)} />)}
          </div>
        </Section>
      </div>

      <Section title="New releases" href="/explore">
        <Shelf>
          {data?.newReleases.map((a) => <AlbumCard key={a.id} album={a} onPlay={() => void playAlbum(a.id, a.title, a.slug)} />)}
        </Shelf>
      </Section>

      {!!data?.yourPlaylists.length && (
        <Section title="Your playlists" href="/playlists">
          <Shelf>{data.yourPlaylists.map((p) => <PlaylistCard key={p.id} playlist={p} onPlay={() => void playPlaylist(p.id, p.title)} />)}</Shelf>
        </Section>
      )}
      <Footer />
    </div>
  );
}
