"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Home page sections built from the listener's real data: continue listening, recently played
// across sources, recent activity, genre and scene discovery, and SoundCloud discoveries.
// Every section hides itself (or shows a short, useful empty state) when there's nothing real to show.
import { formatDuration, SCENES, timeAgo, YOUTUBE_GENRES, type ExternalItemDTO, type PlaylistDTO, type SoundCloudTrackDTO, type TrackDTO, type WorldTrackDTO } from "@openfy/shared";
import { Bookmark, Cloud, Disc3, Headphones, ListMusic, Pause, Play, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { MediaCard } from "@/components/music";
import { PoweredBySoundCloud, SoundCloudTrackCard } from "@/components/soundcloud";
import { Cover, Section, Shelf, Skeleton, cn } from "@/components/ui";
import { WorldTrackCard } from "@/components/world";
import { useApi } from "@/lib/api";
import { artistHref, currentTrack, fromDTO, usePlayer } from "@/lib/player";
import { useProviders } from "@/lib/providers";
import { useMe } from "@/lib/session";

export type RecentItem = { playedAt: string; msPlayed: number; context: string } & ({ kind: "catalog"; track: TrackDTO } | { kind: "world"; track: WorldTrackDTO });

/** Resume the restored queue where the listener left it (the player keeps it across visits). */
export function ContinueListening() {
  const track = usePlayer(currentTrack);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const status = usePlayer((s) => s.status);
  const context = usePlayer((s) => s.context);
  const toggle = usePlayer((s) => s.toggle);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || !track) return null;
  const total = duration || track.durationMs / 1000;
  const pct = total > 0 ? Math.min(100, (position / total) * 100) : 0;
  const playing = status === "playing";
  const href = artistHref(track);
  return (
    <div className="hairline group relative isolate flex items-center gap-4 overflow-hidden rounded-2xl bg-card/80 p-3 pr-4">
      <Cover src={track.coverUrl} alt="" className="absolute inset-0 -z-10 size-full scale-150 opacity-20 blur-2xl" rounded="" />
      <Cover src={track.coverUrl} alt="" className="size-16 shrink-0 shadow-lg shadow-black/40" rounded="rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">{playing ? "Now playing" : "Continue listening"}</p>
        <p className="truncate font-semibold">{track.title}</p>
        <p className="truncate text-xs text-muted">{href ? <Link href={href} className="hover:text-fg hover:underline">{track.artist}</Link> : track.artist}{context?.label ? ` · ${context.label}` : ""}</p>
        <div className="mt-2 flex items-center gap-2 text-[10px] tabular-nums text-muted">
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} /></span>
          {total > 0 && <span>{formatDuration(position * 1000)} / {formatDuration(total * 1000)}</span>}
        </div>
      </div>
      <button onClick={toggle} aria-label={playing ? "Pause" : "Resume"} className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-fg shadow-lg shadow-accent/30 transition hover:scale-105 active:scale-95">
        {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 translate-x-[1px] fill-current" />}
      </button>
    </div>
  );
}

/** Everything played recently (OpenFy, YouTube Music, Audius), newest first. */
export function RecentlyPlayed() {
  const { me } = useMe();
  const { data, isLoading } = useApi<{ items: RecentItem[] }>(me ? "history/recent?limit=24" : null);
  const playTracks = usePlayer((s) => s.playTracks);
  if (!me) return null;
  if (isLoading && !data) return <Skeleton className="h-56" />;
  const items = data?.items ?? [];
  if (!items.length) return null;
  const world = items.filter((i): i is Extract<RecentItem, { kind: "world" }> => i.kind === "world").map((i) => i.track);
  const ctx = { type: "history", label: "Recently played", href: "/library?tab=history" };
  return (
    <Section title="Recently played" href="/library?tab=history">
      <Shelf>
        {items.map((it) => it.kind === "world"
          ? <WorldTrackCard key={`${it.track.provider}:${it.track.id}`} list={world} index={world.indexOf(it.track)} context={ctx} note={timeAgo(it.playedAt)} />
          : <MediaCard key={it.track.id} href={it.track.album ? `/album/${it.track.album.slug}` : `/artist/${it.track.artist.slug}`} cover={it.track.coverUrl} title={it.track.title} subtitle={<>{it.track.artist.name}<span className="block text-muted/80">{timeAgo(it.playedAt)}</span></>}
              onPlay={() => playTracks([fromDTO(it.track)], 0, ctx)} />)}
      </Shelf>
    </Section>
  );
}

type Activity = { at: string; icon: ReactNode; text: ReactNode; href?: string };

/** A short timeline of what the listener did lately: plays, playlist edits, saves and follows. */
export function RecentActivity() {
  const { me } = useMe();
  const recent = useApi<{ items: RecentItem[] }>(me ? "history/recent?limit=24" : null);
  const playlists = useApi<{ items: PlaylistDTO[] }>(me ? "playlists" : null);
  const saved = useApi<{ items: ExternalItemDTO[] }>(me ? "me/external" : null);
  const follows = useApi<{ items: { provider: string; artistId: string; name: string; followedAt: string }[] }>(me ? "world/follows" : null);
  if (!me) return null;
  const week = Date.now() - 14 * 86_400_000;
  const events: Activity[] = [
    ...(recent.data?.items.slice(0, 4) ?? []).map((it) => ({ at: it.playedAt, icon: <Headphones className="size-3.5" />, text: <>Played <b className="font-semibold text-fg">{it.track.title}</b> · {it.kind === "world" ? it.track.artist : it.track.artist.name}</> })),
    ...(playlists.data?.items ?? []).filter((p) => p.owner.id === me.id).slice(0, 6).map((p) => ({ at: p.updatedAt, icon: <ListMusic className="size-3.5" />, text: <>Updated the playlist <b className="font-semibold text-fg">{p.title}</b></>, href: `/playlist/${p.id}` })),
    ...(saved.data?.items ?? []).slice(0, 4).map((i) => ({ at: i.savedAt ?? "", icon: <Bookmark className="size-3.5" />, text: <>Saved <b className="font-semibold text-fg">{i.title}</b> · {i.author}</>, href: "/sources" })),
    ...(follows.data?.items ?? []).slice(0, 4).map((f) => ({ at: f.followedAt, icon: <UserPlus className="size-3.5" />, text: <>Followed <b className="font-semibold text-fg">{f.name}</b></>, href: f.provider === "audius" ? `/world/artist/${encodeURIComponent(f.artistId)}` : `/world/youtube/${encodeURIComponent(f.artistId)}` })),
  ].filter((e) => e.at && Date.parse(e.at) > week).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 8);
  if (!events.length) return null;
  return (
    <Section title="Your recent activity" subtitle="Last two weeks">
      <ol className="hairline divide-y divide-line overflow-hidden rounded-2xl bg-card/60">
        {events.map((e, i) => {
          const body = (
            <span className="flex min-w-0 items-center gap-3 px-4 py-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/[0.07] text-muted">{e.icon}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-muted">{e.text}</span>
              <span className="shrink-0 text-xs text-muted">{timeAgo(e.at)}</span>
            </span>
          );
          return <li key={i}>{e.href ? <Link href={e.href} className="block transition hover:bg-white/[0.04]">{body}</Link> : body}</li>;
        })}
      </ol>
    </Section>
  );
}

/** Genres (YouTube Music) and underground scenes as quick doors into Discover. */
export function GenreDiscovery() {
  return (
    <Section title="Explore by genre" subtitle="Genres and scenes" href="/discover">
      <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
        {YOUTUBE_GENRES.slice(0, 10).map((g, i) => {
          const hue = (i * 47 + 262) % 360;
          return (
            <Link key={g.slug} href={`/world/genre/${g.slug}`} className="group relative h-24 w-40 shrink-0 snap-start overflow-hidden rounded-2xl p-3 text-snow ring-1 ring-white/10 transition hover:-translate-y-0.5" style={{ background: `linear-gradient(135deg, hsl(${hue} 65% 42%), hsl(${(hue + 50) % 360} 70% 16%))` }}>
              <span className="font-bold drop-shadow">{g.name}</span>
              <Disc3 aria-hidden className="absolute -bottom-4 -right-4 size-16 text-snow/20 transition duration-700 group-hover:rotate-180" />
            </Link>
          );
        })}
        {SCENES.slice(0, 8).map((s) => (
          <Link key={s.slug} href={`/discover/${s.slug}`} className="group relative h-24 w-40 shrink-0 snap-start overflow-hidden rounded-2xl p-3 text-snow ring-1 ring-white/10 transition hover:-translate-y-0.5" style={{ background: `radial-gradient(120% 100% at 100% 0%, hsl(${s.hue} 85% 55% / .8), transparent 60%), linear-gradient(160deg, hsl(${(s.hue + 30) % 360} 55% 20%), hsl(${s.hue} 50% 9%))` }}>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-snow/70">Scene</span>
            <span className="block font-bold drop-shadow">{s.name}</span>
          </Link>
        ))}
      </div>
    </Section>
  );
}

/** A rotating SoundCloud scene (when the server has API access), or a small pointer to the SoundCloud page. */
export function SoundCloudDiscoveries() {
  const { me } = useMe();
  const { ready, soundcloud } = useProviders();
  const scene = SCENES[new Date().getDate() % SCENES.length]!;
  const { data } = useApi<{ name: string; tracks: SoundCloudTrackDTO[] }>(ready && soundcloud.search && me ? `soundcloud/scene/${scene.slug}` : null);
  if (!ready) return null;
  if (!soundcloud.search) {
    return (
      <Link href="/soundcloud" className="hairline group flex items-center gap-4 rounded-2xl bg-gradient-to-r from-[#ff5500]/[0.16] via-card to-card p-4 transition hover:from-[#ff5500]/25">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#ff5500] text-white"><Cloud className="size-5" /></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">SoundCloud discoveries</span><span className="block text-xs text-muted">Paste SoundCloud links to play them here; searching SoundCloud needs API access on this server.</span></span>
        <span className="text-xs font-semibold text-[#ff7a33] group-hover:underline">Open</span>
      </Link>
    );
  }
  if (!data?.tracks.length) return null;
  const ctx = { type: "soundcloud-scene", id: scene.slug, label: `${scene.name} on SoundCloud`, href: `/discover/${scene.slug}` };
  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0"><p className="text-xs font-medium uppercase tracking-wider text-[#ff7a33]">SoundCloud discoveries</p><h2 className="truncate text-xl font-bold tracking-tight sm:text-2xl">New {scene.name.toLowerCase()} uploads</h2></div>
        <div className="flex items-center gap-3"><Link href={`/discover/${scene.slug}`} className="text-xs font-semibold text-muted hover:text-fg">Show all</Link><PoweredBySoundCloud /></div>
      </div>
      <Shelf>{data.tracks.slice(0, 16).map((t, i) => <SoundCloudTrackCard key={t.urn} list={data.tracks} index={i} context={ctx} />)}</Shelf>
    </section>
  );
}

/** For listeners with no history yet: where to start (no invented "recommendations"). */
export function StartHere({ empty }: { empty: boolean }) {
  if (!empty) return null;
  const steps = [
    { href: "/world", title: "Play the charts", text: "Top songs in your country and others.", tone: "from-accent/30" },
    { href: "/discover", title: "Find a scene", text: "Phonk, techno, Brazilian funk and more.", tone: "from-[#ff5500]/30" },
    { href: "/local", title: "Add your own files", text: "MP3, FLAC, WAV… they stay on this device.", tone: "from-[#22d3ee]/30" },
    { href: "/playlists?import=1", title: "Bring a playlist", text: "Import M3U, CSV or a text list.", tone: "from-emerald-400/30" },
  ];
  return (
    <section className="space-y-3">
      <div><p className="text-xs font-medium uppercase tracking-wider text-muted">Start here</p><h2 className="text-xl font-bold tracking-tight sm:text-2xl">Play a few songs and OpenFy learns your taste</h2>
        <p className="text-sm text-muted">Your Daily Mix, recently played, stats and monthly recap appear once you&apos;ve listened a little.</p></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((s) => (
          <Link key={s.href} href={s.href} className={cn("hairline rounded-2xl bg-gradient-to-br to-card p-4 transition hover:-translate-y-0.5", s.tone)}>
            <span className="block font-semibold">{s.title}</span><span className="block text-xs text-muted">{s.text}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
