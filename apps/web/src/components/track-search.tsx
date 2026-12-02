"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// One search box over every catalog (YouTube songs first, then OpenFy uploads and — when the
// listener has it on — Audius), used to pick songs for Listening Rooms and Battles.

import type { AnyTrackDTO, TrackDTO, WorldTrackDTO } from "@openfy/shared";
import { useEffect, useState } from "react";
import { ProviderDot } from "@/components/embed-dock";
import { Cover, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useSources } from "@/lib/sources";

export interface PickedTrack {
  /** What the API expects: an OpenFy track id, or "youtube:<id>" / "audius:<id>". */
  ref: string;
  title: string;
  artist: string;
  cover: string;
  any: AnyTrackDTO;
}

export const pickFromAny = (a: AnyTrackDTO): PickedTrack =>
  a.kind === "catalog"
    ? { ref: a.track.id, title: a.track.title, artist: a.track.artist.name, cover: a.track.coverUrl, any: a }
    : { ref: `${a.track.provider}:${a.track.id}`, title: a.track.title, artist: a.track.artist, cover: a.track.artworkUrl, any: a };

export function useAnyTrackSearch(q: string) {
  const [d, setD] = useState("");
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const a = setTimeout(() => setD(q.trim()), 300);
    // YouTube allows about 100 searches a day per server: only once typing has paused.
    const b = setTimeout(() => setSettled(q.trim()), 1000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [q]);
  const ok = d.length >= 2;
  const catalog = useApi<{ tracks: TrackDTO[] }>(ok ? `search?type=tracks&q=${encodeURIComponent(d)}` : null);
  const src = useSources();
  // Audius (no daily limit) live while typing when the listener has it on.
  const world = useApi<{ tracks: WorldTrackDTO[] }>(ok && src.audius ? `world/search?q=${encodeURIComponent(d)}&youtube=0&audius=1` : null);
  const ytReady = settled.length >= 3 && settled === d;
  const yt = useApi<{ youtube: WorldTrackDTO[] | null }>(ytReady ? `world/search?q=${encodeURIComponent(settled)}&audius=0` : null);
  const items: PickedTrack[] = [
    ...(ytReady ? yt.data?.youtube ?? [] : []).slice(0, 6).map((t) => pickFromAny({ kind: "world", track: t })),
    ...(catalog.data?.tracks ?? []).slice(0, 4).map((t) => pickFromAny({ kind: "catalog", track: t })),
    ...(world.data?.tracks ?? []).slice(0, 6).map((t) => pickFromAny({ kind: "world", track: t })),
  ];
  return { items, loading: ok && (catalog.isLoading || world.isLoading || (ytReady && yt.isLoading)), searched: ok };
}

export function TrackSearchResults({ q, onPick, className }: { q: string; onPick: (t: PickedTrack) => void; className?: string }) {
  const { items, loading, searched } = useAnyTrackSearch(q);
  if (!searched) return null;
  return (
    <div className={className ?? "max-h-72 space-y-1 overflow-y-auto"}>
      {loading && !items.length && [0, 1, 2].map((i) => <Skeleton key={i} className="h-11" />)}
      {!loading && !items.length && <p className="p-2 text-sm text-muted">No songs found.</p>}
      {items.map((t) => (
        <button key={t.ref} type="button" onClick={() => onPick(t)} className="flex w-full items-center gap-3 rounded-xl p-1.5 text-left transition hover:bg-white/[0.06]">
          <Cover src={t.cover} alt="" className="size-9 shrink-0" rounded="rounded-md" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm">{t.title}</span>
            <span className="flex items-center gap-1.5 truncate text-xs text-muted">
              {t.any.kind === "world" ? <ProviderDot provider={t.any.track.provider} /> : <span aria-hidden className="inline-block size-2 shrink-0 rounded-full bg-accent" />}
              {t.artist}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
