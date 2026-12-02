"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// A SoundCloud creator: profile and public tracks from SoundCloud's API.
import { formatDuration, type SoundCloudTrackDTO, type SoundCloudUserDTO } from "@openfy/shared";
import { ExternalLink, MapPin } from "lucide-react";
import { use, useEffect, useState } from "react";
import { PlayFab } from "@/components/music";
import { PoweredBySoundCloud, SoundCloudSetup, SoundCloudTrackList } from "@/components/soundcloud";
import { Button, Cover, Empty, ErrorState, Skeleton } from "@/components/ui";
import { formatCount } from "@/components/world";
import { api, useApi } from "@/lib/api";
import { fromSoundCloud, usePlayer } from "@/lib/player";
import { useProviders } from "@/lib/providers";
import { toast } from "@/lib/toast";

export default function SoundCloudCreatorPage({ params }: { params: Promise<{ urn: string }> }) {
  const urn = decodeURIComponent(use(params).urn);
  const { ready, soundcloud } = useProviders();
  const { data, error } = useApi<{ user: SoundCloudUserDTO; tracks: SoundCloudTrackDTO[]; cursor: string | null }>(soundcloud.search ? `soundcloud/users/${encodeURIComponent(urn)}` : null);
  const [extra, setExtra] = useState<SoundCloudTrackDTO[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const playTracks = usePlayer((s) => s.playTracks);
  useEffect(() => { setCursor(data?.cursor ?? null); setExtra([]); }, [data]);
  if (!ready) return <Skeleton className="mt-4 h-64" />;
  if (!soundcloud.search) return <div className="pt-4"><SoundCloudSetup /></div>;
  if (error) return <div className="pt-6"><ErrorState error={error} /></div>;
  if (!data) return <div className="space-y-4 pt-4"><Skeleton className="h-48 rounded-3xl" /><Skeleton className="h-72" /></div>;
  const { user } = data;
  const tracks = [...data.tracks, ...extra];
  const playable = tracks.filter((t) => t.access !== "blocked");
  const total = playable.reduce((n, t) => n + t.durationMs, 0);
  const ctx = { type: "soundcloud-creator", id: urn, label: user.username, href: `/soundcloud/creator/${encodeURIComponent(urn)}` };
  const loadMore = async () => {
    if (!cursor) return;
    setLoading(true);
    try {
      const r = await api<{ tracks: SoundCloudTrackDTO[]; cursor: string | null }>(`soundcloud/users/${encodeURIComponent(urn)}?cursor=${encodeURIComponent(cursor)}`);
      setExtra((x) => [...x, ...r.tracks]);
      setCursor(r.cursor);
    } catch (e) { toast.error(e); } finally { setLoading(false); }
  };
  return (
    <div className="space-y-8 pt-2">
      <header className="relative isolate overflow-hidden rounded-3xl p-6 sm:p-8">
        <Cover src={user.avatarUrl || `/api/v1/art/artist/${encodeURIComponent(urn)}`} alt="" className="absolute inset-0 -z-20 size-full scale-125 opacity-50 blur-3xl" rounded="" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-bg via-bg/60 to-[#ff5500]/20" />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end">
          <Cover src={user.avatarUrl || `/api/v1/art/artist/${encodeURIComponent(urn)}`} alt={user.username} className="size-36 shrink-0 shadow-2xl shadow-black/50 sm:size-44" rounded="rounded-full" priority />
          <div className="min-w-0 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#ff7a33]">SoundCloud creator</p>
            <h1 className="truncate text-3xl font-black tracking-tight sm:text-5xl">{user.username}</h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              {user.followers != null && <span>{formatCount(user.followers)} followers</span>}
              {user.trackCount != null && <span>{user.trackCount.toLocaleString("en")} tracks</span>}
              {(user.city || user.country) && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{[user.city, user.country].filter(Boolean).join(", ")}</span>}
            </p>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <PlayFab size="lg" disabled={!playable.length} onClick={() => playTracks(playable.map(fromSoundCloud), 0, ctx)} />
          <a href={user.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 ring-white/15 transition hover:bg-white/5"><ExternalLink className="size-4" />Open on SoundCloud</a>
          <span className="text-xs text-muted">{playable.length ? `${playable.length} playable · ${formatDuration(total)}` : ""}</span>
          <PoweredBySoundCloud className="ml-auto" />
        </div>
      </header>
      {tracks.length ? <SoundCloudTrackList tracks={tracks} numbered context={ctx} /> : <Empty title="No public tracks">This creator hasn&apos;t shared tracks that can be played outside SoundCloud.</Empty>}
      {cursor && <div className="flex justify-center"><Button variant="secondary" loading={loading} onClick={() => void loadMore()}>Load more</Button></div>}
    </div>
  );
}
