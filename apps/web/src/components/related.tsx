"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// "Related" for the song that's playing: the same station its radio would play (YouTube Music,
// Audius and OpenFy songs) or SoundCloud's own related tracks — never invented, never mixed.
import type { SoundCloudTrackDTO, TrackDTO, WorldTrackDTO } from "@openfy/shared";
import { Radio } from "lucide-react";
import { TrackList } from "@/components/music";
import { SoundCloudTrackList } from "@/components/soundcloud";
import { Button, Empty, Skeleton } from "@/components/ui";
import { WorldTrackList } from "@/components/world";
import { useApi } from "@/lib/api";
import { usePlayer, type PlayerTrack } from "@/lib/player";
import { radioSeedFor } from "@/lib/radio";
import { useProviders } from "@/lib/providers";

const region = () => {
  try { return new Intl.Locale(navigator.language).maximize().region ?? "US"; } catch { return "US"; }
};

export { radioSeedFor };

export function StartRadioButton({ track }: { track: PlayerTrack }) {
  const startRadio = usePlayer((s) => s.startRadio);
  const { soundcloud } = useProviders();
  const seed = radioSeedFor(track, soundcloud.search);
  if (!seed) return null;
  return <Button size="sm" variant="ghost" icon={<Radio className="size-4" />} onClick={() => void startRadio(seed)}>Start radio</Button>;
}

export function RelatedList({ track }: { track: PlayerTrack }) {
  const { soundcloud } = useProviders();
  const seed = radioSeedFor(track, soundcloud.search);
  const path = !seed ? null
    : seed.type === "track" ? `recommendations/radio?type=track&id=${encodeURIComponent(seed.id)}&round=0&exclude=${encodeURIComponent(seed.id)}`
    : seed.type === "world-ytsong" ? `world/radio?type=ytsong&id=${encodeURIComponent(seed.id)}&round=0&exclude=${encodeURIComponent(seed.id)}&region=${region()}`
    : seed.type === "world-track" ? `world/radio?type=track&id=${encodeURIComponent(seed.id)}&round=0&exclude=${encodeURIComponent(seed.id)}`
    : `soundcloud/tracks/${encodeURIComponent(seed.id)}/related`;
  const { data, error, isLoading } = useApi<{ items?: (TrackDTO | WorldTrackDTO)[]; tracks?: SoundCloudTrackDTO[] }>(path);
  if (!seed) {
    return <Empty title="No related music for this song">{track.source === "local" ? "Related songs come from online sources; your own files stay on this device." : "SoundCloud's related tracks need API access on this server."}</Empty>;
  }
  if (error) return <p className="p-3 text-sm text-muted">Couldn&apos;t load related music right now.</p>;
  if (isLoading && !data) return <Skeleton className="h-64" />;
  const ctx = { type: "related", id: track.id, label: `Related to ${track.title}` };
  if (seed.type === "soundcloud") {
    const list = (data?.tracks ?? []).filter((t) => t.access !== "blocked");
    return list.length ? <SoundCloudTrackList tracks={list} context={ctx} /> : <Empty title="SoundCloud has no related tracks for this one" />;
  }
  const items = data?.items ?? [];
  if (!items.length) return <Empty title="Nothing related yet" />;
  if (seed.type === "track") return <TrackList tracks={items as TrackDTO[]} context={ctx} showAlbum={false} compact />;
  return <WorldTrackList tracks={items as WorldTrackDTO[]} context={ctx} />;
}
