"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// A SoundCloud playlist or album, from SoundCloud's API.
import { formatDuration, type SoundCloudPlaylistDTO, type SoundCloudTrackDTO } from "@openfy/shared";
import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { use } from "react";
import { PlayFab } from "@/components/music";
import { PoweredBySoundCloud, SoundCloudSetup, SoundCloudTrackList } from "@/components/soundcloud";
import { Cover, Empty, ErrorState, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { fromSoundCloud, usePlayer } from "@/lib/player";
import { useProviders } from "@/lib/providers";

export default function SoundCloudPlaylistPage({ params }: { params: Promise<{ urn: string }> }) {
  const urn = decodeURIComponent(use(params).urn);
  const { ready, soundcloud } = useProviders();
  const { data, error } = useApi<{ playlist: SoundCloudPlaylistDTO; tracks: SoundCloudTrackDTO[] }>(soundcloud.search ? `soundcloud/playlists/${encodeURIComponent(urn)}` : null);
  const playTracks = usePlayer((s) => s.playTracks);
  if (!ready) return <Skeleton className="mt-4 h-64" />;
  if (!soundcloud.search) return <div className="pt-4"><SoundCloudSetup /></div>;
  if (error) return <div className="pt-6"><ErrorState error={error} /></div>;
  if (!data) return <div className="space-y-4 pt-4"><Skeleton className="h-48 rounded-3xl" /><Skeleton className="h-72" /></div>;
  const { playlist: p, tracks } = data;
  const playable = tracks.filter((t) => t.access !== "blocked");
  const ctx = { type: "soundcloud-playlist", id: urn, label: p.title, href: `/soundcloud/playlist/${encodeURIComponent(urn)}` };
  return (
    <div className="space-y-8 pt-2">
      <header className="relative isolate overflow-hidden rounded-3xl p-6 sm:p-8">
        <Cover src={p.artworkUrl || `/api/v1/art/playlist/${encodeURIComponent(urn)}`} alt="" className="absolute inset-0 -z-20 size-full scale-125 opacity-50 blur-3xl" rounded="" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-bg via-bg/60 to-[#ff5500]/20" />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end">
          <Cover src={p.artworkUrl || `/api/v1/art/playlist/${encodeURIComponent(urn)}`} alt={p.title} className="size-40 shrink-0 shadow-2xl shadow-black/50 sm:size-52" rounded="rounded-2xl" priority />
          <div className="min-w-0 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#ff7a33]">SoundCloud {p.kind}</p>
            <h1 className="line-clamp-2 text-3xl font-black tracking-tight sm:text-5xl">{p.title}</h1>
            <p className="text-sm text-muted">
              {p.owner.urn ? <Link href={`/soundcloud/creator/${encodeURIComponent(p.owner.urn)}`} className="font-semibold text-fg hover:underline">{p.owner.username}</Link> : p.owner.username}
              {` · ${p.trackCount} tracks${p.durationMs ? ` · ${formatDuration(p.durationMs)}` : ""}`}
            </p>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <PlayFab size="lg" disabled={!playable.length} onClick={() => playTracks(playable.map(fromSoundCloud), 0, ctx)} />
          <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 ring-white/15 transition hover:bg-white/5"><ExternalLink className="size-4" />Open on SoundCloud</a>
          <PoweredBySoundCloud className="ml-auto" />
        </div>
      </header>
      {tracks.length ? <SoundCloudTrackList tracks={tracks} numbered context={ctx} /> : <Empty title="No playable tracks">SoundCloud didn&apos;t return tracks that can play outside its site.</Empty>}
    </div>
  );
}
