"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import { formatDuration, formatMinutes, LICENSES, type AlbumDTO, type LicenseCode } from "@openfy/shared";
import { Flag, Heart, ListPlus, Radio } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { AlbumCard, Menu, PlayFab, TrackList } from "@/components/music";
import { Cover, ErrorState, IconButton, Section, Shelf, Skeleton, cn } from "@/components/ui";
import { playAlbum } from "@/lib/actions";
import { api, useApi } from "@/lib/api";
import { usePlayer } from "@/lib/player";
import { useRequireAuth } from "@/lib/session";
import { useDialogs } from "@/lib/stores";
import { toast } from "@/lib/toast";

export default function AlbumPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error, mutate } = useApi<{ album: AlbumDTO; moreByArtist: AlbumDTO[] }>(`albums/${id}`);
  const s = usePlayer();
  const guard = useRequireAuth();
  const open = useDialogs((d) => d.open);
  const [saving, setSaving] = useState(false);
  if (error) return <div className="pt-6"><ErrorState error={error} /></div>;
  if (!data) return <div className="space-y-6 pt-6"><Skeleton className="h-60" /><Skeleton className="h-96" /></div>;
  const a = data.album;
  const tracks = a.tracks ?? [];
  const ctx = { type: "album", id: a.id, label: a.title, href: `/album/${a.slug}` };
  const isPlaying = s.context?.type === "album" && s.context.id === a.id && s.status === "playing";
  const licenses = [...new Set(tracks.map((t) => t.license))];
  const save = guard(async () => {
    setSaving(true);
    try { await api(`albums/${a.id}/save`, { method: a.saved ? "DELETE" : "PUT" }); await mutate(); toast.success(a.saved ? "Removed from library" : "Saved to library"); } catch (e) { toast.error(e); } finally { setSaving(false); }
  }, "Sign in to save albums");

  return (
    <div className="space-y-8">
      <header className="relative isolate -mx-4 -mt-16 flex flex-col gap-6 px-4 pb-6 pt-24 sm:-mx-6 sm:flex-row sm:items-end sm:px-6">
        <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden opacity-60"><Cover src={a.coverUrl} alt="" className="size-full scale-150 blur-3xl" rounded="" /></div>
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-transparent to-surface" />
        <Cover src={a.coverUrl} alt={a.title} className="mx-auto size-56 shrink-0 shadow-2xl shadow-black/60 sm:mx-0" rounded="rounded-2xl" priority />
        <div className="min-w-0 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/70">{a.type.toLowerCase()}</p>
          <h1 className="text-4xl font-black tracking-tight sm:text-6xl">{a.title}</h1>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-white/80">
            <Link href={`/artist/${a.artist.slug}`} className="font-semibold text-fg hover:underline">{a.artist.name}</Link>
            <span>· {new Date(a.releaseDate).getFullYear()}</span><span>· {a.trackCount} songs, {formatMinutes(a.durationMs)}</span>
          </p>
          {a.description && <p className="max-w-2xl text-sm text-muted">{a.description}</p>}
        </div>
      </header>
      <div className="flex items-center gap-2">
        <PlayFab size="lg" playing={isPlaying} onClick={() => (s.context?.id === a.id ? s.toggle() : s.playDTOs(tracks, 0, ctx))} />
        <IconButton label={a.saved ? "Remove from library" : "Save to library"} size="lg" onClick={save} disabled={saving} className={cn(a.saved && "!text-accent")}><Heart className={cn("size-6", a.saved && "fill-current")} /></IconButton>
        <Menu items={[
          { label: "Add all to playlist", icon: <ListPlus />, onClick: guard(() => open({ addToPlaylist: tracks.map((t) => t.id) })) },
          { label: "Start radio", icon: <Radio />, onClick: () => tracks[0] && void s.startRadio({ type: "track", id: tracks[0].id, label: `${a.title} Radio` }) },
          { label: "Report album", icon: <Flag />, onClick: guard(() => open({ report: { targetType: "album", targetId: a.id, label: a.title } })) },
        ]} />
      </div>
      <TrackList tracks={tracks} context={ctx} numbered showAlbum={false} showCover={false} extraMeta={(t) => t.bpm ? <span className="hidden text-muted/70 sm:inline">· {Math.round(t.bpm)} BPM · {t.camelotKey}</span> : null} />
      <div className="space-y-1 text-xs text-muted">
        <p>{new Date(a.releaseDate).toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric" })}</p>
        <p>℗ {a.label} · {licenses.map((l) => LICENSES[l as LicenseCode]?.label ?? l).join(", ")}</p>
        {tracks[0]?.attribution && <p>{tracks[0].attribution}</p>}
        <p>Total {formatDuration(a.durationMs)}</p>
      </div>
      {!!data.moreByArtist.length && <Section title={`More by ${a.artist.name}`} href={`/artist/${a.artist.slug}`}><Shelf>{data.moreByArtist.map((x) => <AlbumCard key={x.id} album={x} onPlay={() => void playAlbum(x.id, x.title, x.slug)} />)}</Shelf></Section>}
    </div>
  );
}
