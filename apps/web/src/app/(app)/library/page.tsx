"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import { formatDuration, timeAgo, type AlbumDTO, type ArtistDTO, type Page, type PlaylistDTO, type TrackDTO } from "@openfy/shared";
import { Heart, History, Library as LibraryIcon, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AlbumCard, ArtistCard, PlayFab, PlaylistCard, TrackList } from "@/components/music";
import { Button, Cover, Empty, PageHeader, Skeleton, Tabs } from "@/components/ui";
import { playAlbum, playPlaylist } from "@/lib/actions";
import { api, useApi } from "@/lib/api";
import { usePlayer } from "@/lib/player";
import { useMe } from "@/lib/session";
import { toast } from "@/lib/toast";

type Tab = "playlists" | "liked" | "albums" | "artists" | "history";
interface Lib { liked: (TrackDTO & { likedAt: string })[]; albums: AlbumDTO[]; artists: ArtistDTO[]; playlists: PlaylistDTO[] }
type HistoryItem = { id: string; playedAt: string; msPlayed: number; completed: boolean; source: string; track: TrackDTO };

function HistoryTab() {
  const [cursor, setCursor] = useState<string | null>(null);
  const [pages, setPages] = useState<HistoryItem[]>([]);
  const { data, mutate } = useApi<Page<HistoryItem>>(`history?limit=50${cursor ? `&cursor=${cursor}` : ""}`);
  const items = [...pages, ...(data?.items ?? [])];
  const playDTOs = usePlayer((s) => s.playDTOs);
  const clear = async () => {
    if (!confirm("Clear your entire listening history? Statistics and recommendations will reset.")) return;
    try { await api("history", { method: "DELETE" }); setPages([]); setCursor(null); await mutate(); toast.success("History cleared"); } catch (e) { toast.error(e); }
  };
  if (!data) return <Skeleton className="h-96" />;
  if (!items.length) return <Empty icon={<History className="size-5" />} title="No listening history yet">Songs you play will show up here.</Empty>;
  return (
    <div className="space-y-3">
      <div className="flex justify-end"><Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={() => void clear()}>Clear history</Button></div>
      <div className="divide-y divide-line">
        {items.map((h, i) => (
          <div key={h.id} className="flex items-center gap-3 py-2">
            <button aria-label={`Play ${h.track.title}`} onClick={() => playDTOs(items.map((x) => x.track), i, { type: "history", label: "Listening history" })}><Cover src={h.track.coverUrl} alt="" className="size-10" rounded="rounded-md" /></button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{h.track.title}</p>
              <p className="truncate text-xs text-muted"><Link href={`/artist/${h.track.artist.slug}`} className="hover:underline">{h.track.artist.name}</Link> · via {h.source}</p>
            </div>
            <span className="hidden text-xs text-muted sm:block">{formatDuration(h.msPlayed)} {h.completed ? "· full" : ""}</span>
            <span className="w-20 text-right text-xs text-muted">{timeAgo(h.playedAt)}</span>
          </div>
        ))}
      </div>
      {data.nextCursor && <Button variant="outline" className="w-full" onClick={() => { setPages(items); setCursor(data.nextCursor); }}>Load more</Button>}
    </div>
  );
}

function LibraryInner() {
  const params = useSearchParams();
  const router = useRouter();
  const tab = (params.get("tab") as Tab) || "playlists";
  const { me, loading } = useMe();
  const { data } = useApi<Lib>(me ? "library" : null);
  const playDTOs = usePlayer((s) => s.playDTOs);
  if (!loading && !me) return <div className="pt-6"><Empty icon={<LibraryIcon className="size-5" />} title="Your library lives here" action={<Link href="/login?next=/library" className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-semibold text-bg">Sign in</Link>}>Save songs, albums, artists and playlists to find them fast.</Empty></div>;
  const setTab = (t: Tab) => router.replace(`/library?tab=${t}`);
  return (
    <div className="space-y-6 pt-2">
      <PageHeader eyebrow="Your collection" title="Library" />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: "playlists", label: "Playlists", count: data?.playlists.length }, { id: "liked", label: "Liked Songs", count: data?.liked.length },
        { id: "albums", label: "Albums", count: data?.albums.length }, { id: "artists", label: "Artists", count: data?.artists.length }, { id: "history", label: "History" },
      ]} />
      {!data && tab !== "history" && <Skeleton className="h-96" />}
      {data && tab === "playlists" && (data.playlists.length ? <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">{data.playlists.map((p) => <PlaylistCard key={p.id} playlist={p} onPlay={() => void playPlaylist(p.id, p.title)} />)}</div> : <Empty title="No playlists yet" action={<Link href="/playlists" className="text-sm font-semibold text-accent">Create one →</Link>}>Make a playlist or save one from the community.</Empty>)}
      {data && tab === "liked" && (data.liked.length ? (
        <div className="space-y-6">
          <div className="flex items-center gap-5 rounded-3xl bg-gradient-to-br from-accent/40 via-accent-2/10 to-transparent p-6">
            <div className="grid size-28 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-accent to-accent-2 shadow-2xl"><Heart className="size-12 fill-accent-fg text-accent-fg" /></div>
            <div><p className="text-xs font-semibold uppercase tracking-widest text-muted">Playlist</p><h2 className="text-3xl font-black">Liked Songs</h2><p className="text-sm text-muted">{data.liked.length} songs</p></div>
            <PlayFab size="lg" className="ml-auto" onClick={() => playDTOs(data.liked, 0, { type: "liked", label: "Liked Songs", href: "/library?tab=liked" })} />
          </div>
          <TrackList tracks={data.liked} context={{ type: "liked", label: "Liked Songs", href: "/library?tab=liked" }} />
        </div>
      ) : <Empty icon={<Heart className="size-5" />} title="Songs you like will appear here">Tap the heart on any track.</Empty>)}
      {data && tab === "albums" && (data.albums.length ? <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">{data.albums.map((a) => <AlbumCard key={a.id} album={a} onPlay={() => void playAlbum(a.id, a.title, a.slug)} />)}</div> : <Empty title="No saved albums">Save albums with the heart on any album page.</Empty>)}
      {data && tab === "artists" && (data.artists.length ? <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">{data.artists.map((a) => <ArtistCard key={a.id} artist={a} />)}</div> : <Empty title="You're not following any artists">Follow artists to hear about their new releases.</Empty>)}
      {tab === "history" && <HistoryTab />}
    </div>
  );
}

export default function LibraryPage() {
  return <Suspense><LibraryInner /></Suspense>;
}
