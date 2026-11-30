"use client";
// Shared view for a genre or mood collection.
import type { AlbumDTO, Page, TrackDTO } from "@openfy/shared";
import { Radio, Shuffle } from "lucide-react";
import { AlbumCard, PlayFab, TrackList } from "@/components/music";
import { Button, Cover, ErrorState, Section, Shelf, Skeleton } from "@/components/ui";
import { playAlbum } from "@/lib/actions";
import { useApi } from "@/lib/api";
import { usePlayer } from "@/lib/player";

export function Collection({ kind, slug }: { kind: "genre" | "mood"; slug: string }) {
  const { data: meta } = useApi<{ items: { slug: string; name: string; hue: number; trackCount: number }[] }>(kind === "genre" ? "genres" : "moods");
  const info = meta?.items.find((x) => x.slug === slug);
  const { data, error } = useApi<Page<TrackDTO>>(`tracks?${kind}=${encodeURIComponent(slug)}&limit=100`);
  const { data: albums } = useApi<Page<AlbumDTO>>(kind === "genre" ? `albums?genre=${encodeURIComponent(slug)}` : null);
  const s = usePlayer();
  const ctx = { type: kind, id: slug, label: info?.name ?? slug, href: `/explore/${kind}/${slug}` };
  if (error) return <ErrorState error={error} />;
  return (
    <div className="space-y-8">
      <header className="relative isolate -mx-4 -mt-16 flex min-h-72 items-end gap-6 overflow-hidden px-4 pb-6 pt-24 sm:-mx-6 sm:px-6" style={{ background: info ? `linear-gradient(180deg, hsl(${info.hue} 60% 35% / .8), transparent)` : undefined }}>
        <Cover src={`/api/v1/art/${kind}/${slug}${info ? `?hue=${info.hue}` : ""}`} alt="" className="hidden size-48 shrink-0 shadow-2xl sm:block" rounded="rounded-2xl" priority />
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/70">{kind === "genre" ? "Genre" : "Mood"}</p>
          <h1 className="text-4xl font-black tracking-tight sm:text-6xl">{info?.name ?? " "}</h1>
          <p className="text-sm text-white/70">{info?.trackCount ?? "…"} tracks on OpenFy</p>
        </div>
      </header>
      <div className="flex items-center gap-3">
        <PlayFab size="lg" disabled={!data?.items.length} onClick={() => data && s.playDTOs(data.items, 0, ctx)} />
        <Button variant="outline" disabled={!data?.items.length} icon={<Shuffle className="size-4" />} onClick={() => { if (!data) return; if (!s.shuffle) s.toggleShuffle(); s.playDTOs(data.items, Math.floor(Math.random() * data.items.length), ctx); }}>Shuffle</Button>
        <Button variant="outline" icon={<Radio className="size-4" />} onClick={() => void s.startRadio({ type: kind, id: slug, label: `${info?.name ?? slug} Radio` })}>Radio</Button>
      </div>
      {data ? <TrackList tracks={data.items} context={ctx} /> : <Skeleton className="h-96" />}
      {!!albums?.items.length && <Section title="Releases"><Shelf>{albums.items.map((a) => <AlbumCard key={a.id} album={a} onPlay={() => void playAlbum(a.id, a.title, a.slug)} />)}</Shelf></Section>}
    </div>
  );
}
