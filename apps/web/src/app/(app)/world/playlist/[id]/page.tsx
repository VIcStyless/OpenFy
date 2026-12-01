"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// An Audius playlist or album.

import { formatDuration, type WorldPlaylistDTO, type WorldTrackDTO } from "@openfy/shared";
import { ExternalLink, Shuffle } from "lucide-react";
import Link from "next/link";
import { use } from "react";
import { formatCount, PlayAll, WorldTrackList } from "@/components/world";
import { Button, Cover, ErrorState, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { fromWorld, usePlayer } from "@/lib/player";

export default function WorldPlaylistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error, mutate } = useApi<{ playlist: WorldPlaylistDTO; tracks: WorldTrackDTO[] }>(`world/playlist/${encodeURIComponent(id)}`);
  const playTracks = usePlayer((s) => s.playTracks);
  if (error) return <div className="pt-6"><ErrorState error={error} retry={() => void mutate()} /></div>;
  if (!data) return <div className="space-y-6 pt-6"><Skeleton className="h-64" /><Skeleton className="h-96" /></div>;
  const { playlist: p, tracks } = data;
  const ctx = { type: "world-playlist", id: p.id, label: p.name, href: `/world/playlist/${p.id}` };
  const total = tracks.reduce((s, t) => s + t.durationMs, 0);

  return (
    <div className="space-y-8 pt-2">
      <header className="flex flex-col gap-6 sm:flex-row sm:items-end">
        <Cover src={p.artworkUrl} alt={p.name} className="aspect-square w-48 shrink-0 shadow-2xl shadow-black/60 sm:w-56" rounded="rounded-2xl" priority />
        <div className="min-w-0 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">{p.isAlbum ? "Album" : "Playlist"} · Audius</p>
          <h1 className="break-words text-3xl font-black tracking-tight sm:text-5xl">{p.name}</h1>
          {p.description && <p className="line-clamp-3 max-w-2xl whitespace-pre-line text-sm text-muted">{p.description}</p>}
          <p className="text-sm text-muted">
            {p.owner.id ? <Link href={`/world/artist/${p.owner.id}`} className="font-semibold text-fg hover:underline">{p.owner.name}</Link> : p.owner.name}
            {" · "}{tracks.length} {tracks.length === 1 ? "track" : "tracks"}{total ? ` · ${formatDuration(total)}` : ""}{p.plays ? ` · ${formatCount(p.plays)} plays` : ""}
          </p>
        </div>
      </header>
      <div className="flex flex-wrap items-center gap-3">
        <PlayAll tracks={tracks} context={ctx} />
        <Button variant="ghost" icon={<Shuffle className="size-4" />} disabled={!tracks.length} onClick={() => playTracks([...tracks].sort(() => Math.random() - 0.5).map(fromWorld), 0, ctx)}>Shuffle</Button>
        <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-muted ring-1 ring-white/15 transition hover:text-fg hover:ring-white/30">
          Open on Audius <ExternalLink className="size-3.5" />
        </a>
      </div>
      {tracks.length ? <WorldTrackList tracks={tracks} numbered showGenre context={ctx} /> : <p className="text-sm text-muted">None of this playlist&apos;s tracks can be streamed.</p>}
    </div>
  );
}
