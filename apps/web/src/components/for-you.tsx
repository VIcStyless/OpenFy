"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// "Made for you" from the world catalog: the Daily Mix, new artists and "because you listen to"
// shelves, each song with the reason it was picked (GET /recommendations/for-you).

import type { PlaylistDTO, WorldTrackDTO } from "@openfy/shared";
import { motion } from "framer-motion";
import { ListPlus, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useApi } from "@/lib/api";
import type { PlayContext } from "@/lib/player";
import { useSources } from "@/lib/sources";
import { toast } from "@/lib/toast";
import { Button, Cover, Section, Shelf, Skeleton } from "./ui";
import { PlayAll, WorldTrackCard, WorldTrackList, worldKey } from "./world";

export interface ForYouItem { track: WorldTrackDTO; reason: string; isNewArtist: boolean }
export interface ForYouShelf { title: string; subtitle: string; href: string | null; items: ForYouItem[] }
export interface ForYouResult { coldStart: boolean; daily: ForYouItem[]; fresh: ForYouItem[]; because: ForYouShelf[]; topArtists: string[] }

const notesOf = (items: ForYouItem[]) => new Map(items.map((i) => [worldKey(i.track), i.reason]));

/** Creates a playlist from world-catalog songs (50 per request) and opens it. */
export async function saveWorldPlaylist(title: string, description: string, tracks: WorldTrackDTO[]): Promise<PlaylistDTO> {
  const { playlist } = await api<{ playlist: PlaylistDTO }>("playlists", { body: { title: title.slice(0, 100), description: description.slice(0, 500), isPublic: false } });
  for (let i = 0; i < tracks.length; i += 50) {
    await api(`playlists/${playlist.id}/tracks`, { body: { world: tracks.slice(i, i + 50).map((t) => ({ provider: t.provider, id: t.id })) } });
  }
  return playlist;
}

export function SaveAsPlaylist({ title, description, tracks }: { title: string; description: string; tracks: WorldTrackDTO[] }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <Button size="sm" variant="outline" icon={<ListPlus className="size-4" />} disabled={busy || !tracks.length} onClick={async () => {
      setBusy(true);
      try {
        const p = await saveWorldPlaylist(title, description, tracks);
        toast.success(`Saved "${p.title}" to your playlists`);
        router.push(`/playlist/${p.id}`);
      } catch (e) {
        toast.error(e);
      } finally {
        setBusy(false);
      }
    }}>Save as playlist</Button>
  );
}

function Collage({ tracks }: { tracks: WorldTrackDTO[] }) {
  const covers = tracks.slice(0, 4);
  return (
    <div className="grid size-40 shrink-0 grid-cols-2 grid-rows-2 overflow-hidden rounded-2xl shadow-2xl shadow-black/50 sm:size-48">
      {covers.map((t, i) => <Cover key={i} src={t.artworkUrl} alt="" className="size-full" rounded="" />)}
    </div>
  );
}

function DailyMix({ data }: { data: ForYouResult }) {
  const tracks = data.daily.map((d) => d.track);
  const ctx: PlayContext = { type: "world-mix", id: "daily", label: data.coldStart ? "Start here" : "Daily Mix", href: "/" };
  const newCount = data.daily.filter((d) => d.isNewArtist).length;
  const from = data.topArtists.length ? `${data.topArtists.join(", ")} and ${newCount} new finds` : "this week's most played songs";
  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
      className="hairline relative isolate overflow-hidden rounded-3xl bg-card"
      aria-labelledby="daily-mix-title"
    >
      <div className="absolute inset-0 -z-10 opacity-35"><Cover src={tracks[0]?.artworkUrl ?? ""} alt="" className="size-full scale-125 blur-3xl" rounded="" /></div>
      <div className="absolute inset-0 -z-10 bg-gradient-to-br from-card/40 via-card/80 to-card" />
      <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 sm:flex-row lg:flex-col">
          <Collage tracks={tracks} />
          <div className="min-w-0 space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-accent"><Sparkles className="size-3.5" />Made for you</p>
            <h2 id="daily-mix-title" className="text-3xl font-black tracking-tight">{data.coldStart ? "Start here" : "Your Daily Mix"}</h2>
            <p className="max-w-xs text-sm text-muted">
              {data.coldStart
                ? "Popular songs to get you going. Your mix gets personal as you listen."
                : `${tracks.length} songs from ${from}. New every day.`}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <PlayAll tracks={tracks} context={ctx} className="!size-12" />
              {!data.coldStart && <SaveAsPlaylist title={`Daily Mix · ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" })}`} description={`Songs picked for you from ${from}.`} tracks={tracks} />}
            </div>
          </div>
        </div>
        <div className="min-w-0">
          <WorldTrackList tracks={tracks.slice(0, 6)} all={tracks} context={ctx} numbered notes={notesOf(data.daily)} />
          {tracks.length > 6 && <p className="mt-2 px-2 text-xs text-muted">+ {tracks.length - 6} more songs in the mix</p>}
        </div>
      </div>
    </motion.section>
  );
}

/** Home page "Made for you": shown to signed-in listeners. */
export function ForYouHome({ region }: { region: string }) {
  const src = useSources();
  const { data, error } = useApi<ForYouResult>(src.ready ? `recommendations/for-you?region=${region}&${src.param}` : null);
  if (error) return null; // personal picks are a bonus; the rest of the page still works
  if (!data) {
    return (
      <div className="space-y-4" aria-label="Loading your picks">
        <Skeleton className="h-72 rounded-3xl" />
        <div className="flex gap-4 overflow-hidden">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-56 w-44 shrink-0" />)}</div>
      </div>
    );
  }
  if (!data.daily.length) return null;
  return (
    <>
      <DailyMix data={data} />
      {data.fresh.length >= 4 && (
        <Section title="Discover something new" subtitle="Artists you haven't played yet">
          <Shelf>{data.fresh.map((f, i) => <WorldTrackCard key={worldKey(f.track)} list={data.fresh.map((x) => x.track)} index={i} note={f.reason} context={{ type: "world-mix", id: "fresh", label: "Discover something new", href: "/" }} />)}</Shelf>
        </Section>
      )}
      {data.because.map((b) => (
        <Section key={b.title} title={b.title} subtitle={b.subtitle} action={b.href ? <Link href={b.href} className="text-xs font-semibold text-muted hover:text-fg">Artist page</Link> : undefined}>
          <Shelf>{b.items.map((f, i) => <WorldTrackCard key={worldKey(f.track)} list={b.items.map((x) => x.track)} index={i} note={f.reason} context={{ type: "world-mix", id: b.title, label: b.title, href: "/" }} />)}</Shelf>
        </Section>
      ))}
    </>
  );
}

/** Discover tab of AI Music: the same picks as a list with reasons. */
export function ForYouList({ region }: { region: string }) {
  const src = useSources();
  const { data, error } = useApi<ForYouResult>(src.ready ? `recommendations/for-you?region=${region}&${src.param}` : null);
  if (error) return <p className="text-sm text-muted">Couldn&apos;t load your picks right now.</p>;
  if (!data) return <Skeleton className="h-80" />;
  const items = [...data.daily, ...data.fresh.filter((f) => !data.daily.some((d) => worldKey(d.track) === worldKey(f.track)))];
  const tracks = items.map((i) => i.track);
  const ctx: PlayContext = { type: "world-mix", id: "discover", label: "Picked for you", href: "/ai" };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <PlayAll tracks={tracks} context={ctx} />
        <SaveAsPlaylist title="Picked for you" description={`${src.label} songs picked from what you play.`} tracks={tracks} />
        <span className="text-xs text-muted">{data.coldStart ? "Play a few songs and these become personal." : `From ${src.label}, based on what you play.`}</span>
      </div>
      <WorldTrackList tracks={tracks} context={ctx} numbered notes={notesOf(items)} />
    </div>
  );
}
