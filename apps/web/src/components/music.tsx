"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Track lists, cards and music actions.

import { useDisplay, useMods } from "@/lib/mods";
import { EditedMark } from "./mods";
import { formatDuration, PROVIDER_LABEL, worldArtistHref, type AlbumDTO, type ArtistDTO, type PlaylistDTO, type TrackDTO, type WorldTrackDTO } from "@openfy/shared";
import { motion } from "framer-motion";
import { BadgeCheck, Disc3, Flag, GripVertical, Heart, ListEnd, ListPlus, ListStart, MoreHorizontal, Pause, PencilLine, Play, Radio, Trash2, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { fromDTO, fromWorld, usePlayer, type PlayContext } from "@/lib/player";
import { useRequireAuth } from "@/lib/session";
import { useWindowedList } from "@/lib/use-window";
import { useDialogs, useIsLiked, useLikes } from "@/lib/stores";
import { toast } from "@/lib/toast";
import { Badge, Cover, IconButton, cn } from "./ui";
import { useWorldTrackMenu } from "./world-menu";

export function EqBars({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex h-3.5 items-end gap-[2px]", className)} aria-label="Now playing">
      {[0, 0.2, 0.4].map((d) => (
        <span key={d} className="w-[3px] origin-bottom animate-eq rounded-full bg-accent" style={{ animationDelay: `${d}s`, height: "100%" }} />
      ))}
    </span>
  );
}

export function LikeButton({ track, size = "sm", className }: { track: { id: string; liked?: boolean }; size?: "sm" | "md"; className?: string }) {
  const liked = useIsLiked(track.id, track.liked);
  const toggle = useLikes((s) => s.toggle);
  const guard = useRequireAuth();
  const [burst, setBurst] = useState(0);
  return (
    <IconButton
      label={liked ? "Remove from Liked Songs" : "Save to Liked Songs"}
      size={size}
      data-liked={liked}
      className={cn(liked && "!text-accent", className)}
      onClick={guard(() => { if (!liked) setBurst((b) => b + 1); void toggle(track.id, liked); }, "Sign in to save songs")}
    >
      <Heart key={burst} className={cn(size === "sm" ? "size-4" : "size-5", liked && "fill-current", burst > 0 && liked && "like-pop")} />
      {burst > 0 && liked && <span key={`r${burst}`} className="like-ring" aria-hidden />}
    </IconButton>
  );
}

// ── Popover menu ─────────────────────────────────────────────────
export interface MenuItem { label: string; icon?: ReactNode; onClick: () => void; danger?: boolean; hidden?: boolean }

export function Menu({ items, label = "More options", trigger }: { items: MenuItem[]; label?: string; trigger?: ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    // Close when the button actually moves (the menu would float away from it), not when
    // something unrelated scrolls — e.g. lyrics following the music — or on a tiny settle scroll.
    const start = btn.current?.getBoundingClientRect();
    const onScroll = () => {
      const r = btn.current?.getBoundingClientRect();
      if (!r || !start || Math.abs(r.top - start.top) > 6 || Math.abs(r.left - start.left) > 6) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("scroll", onScroll, true); window.removeEventListener("resize", close); window.removeEventListener("keydown", onKey); };
  }, [pos]);
  const open = () => {
    const r = btn.current!.getBoundingClientRect();
    const w = 240, h = items.filter((i) => !i.hidden).length * 40 + 12;
    setPos({ x: Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)), y: r.bottom + h > window.innerHeight - 8 ? Math.max(8, r.top - h) : r.bottom + 4 });
  };
  return (
    <>
      <button ref={btn} aria-label={label} title={label} aria-haspopup="menu" onClick={(e) => { e.stopPropagation(); if (pos) setPos(null); else open(); }} className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-white/5 hover:text-fg">
        {trigger ?? <MoreHorizontal className="size-4" />}
      </button>
      {pos && typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[90]" onMouseDown={() => setPos(null)}>
            <motion.div
              role="menu"
              initial={{ opacity: 0, scale: 0.96, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.12 }}
              style={{ left: pos.x, top: pos.y }}
              className="hairline fixed w-60 rounded-2xl bg-elevated p-1.5 shadow-2xl shadow-black/50"
              onMouseDown={(e) => e.stopPropagation()}
            >
              {items.filter((i) => !i.hidden).map((i) => (
                <button key={i.label} role="menuitem" onClick={() => { setPos(null); i.onClick(); }} className={cn("flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition hover:bg-white/[0.07]", i.danger ? "text-danger" : "text-fg")}>
                  <span className="text-muted [&>svg]:size-4">{i.icon}</span>
                  {i.label}
                </button>
              ))}
            </motion.div>
          </div>,
          document.body,
        )}
    </>
  );
}

export function useTrackMenu(track: TrackDTO, extra: MenuItem[] = []): MenuItem[] {
  const router = useRouter();
  const addToQueue = usePlayer((s) => s.addToQueue);
  const startRadio = usePlayer((s) => s.startRadio);
  const open = useDialogs((s) => s.open);
  const guard = useRequireAuth();
  return [
    { label: "Play next", icon: <ListStart />, onClick: () => { if (addToQueue([fromDTO(track)], "next")) toast.info(`"${track.title}" will play next`); } },
    { label: "Add to queue", icon: <ListEnd />, onClick: () => { if (addToQueue([fromDTO(track)])) toast.info("Added to queue"); } },
    { label: "Add to playlist", icon: <ListPlus />, onClick: guard(() => open({ addToPlaylist: [track.id] }), "Sign in to build playlists") },
    { label: "Start track radio", icon: <Radio />, onClick: () => void startRadio({ type: "track", id: track.id, label: `${track.title} Radio` }) },
    { label: "Go to artist", icon: <User />, onClick: () => router.push(`/artist/${track.artist.slug}`) },
    { label: "Customize display…", icon: <PencilLine />, onClick: () => useMods.getState().edit({ key: `catalog:${track.id}`, title: track.title, artist: track.artist.name, coverUrl: track.coverUrl, source: "catalog" }) },
    { label: "Go to album", icon: <Disc3 />, onClick: () => track.album && router.push(`/album/${track.album.slug}`), hidden: !track.album },
    ...extra,
    { label: "Report", icon: <Flag />, onClick: guard(() => open({ report: { targetType: "track", targetId: track.id, label: track.title } })) },
  ];
}

// ── Track list ───────────────────────────────────────────────────
type CatalogRow = TrackDTO & { entryId?: string; kind?: "catalog" };
/** A world-catalog item inside an OpenFy list (e.g. a mixed playlist). */
export type WorldRow = WorldTrackDTO & { entryId?: string; kind: "world" };
export type Row = CatalogRow | WorldRow;
const isWorldRow = (r: Row): r is WorldRow => r.kind === "world";
const rowToPlayer = (r: Row) => (isWorldRow(r) ? fromWorld(r) : fromDTO(r));
const rowKey = (r: Row) => (isWorldRow(r) ? `${r.provider}:${r.id}` : r.id);

export function TrackList({
  tracks, context, numbered = false, showAlbum = true, showCover = true, onRemove, onMove, extraMeta, compact,
}: {
  tracks: Row[];
  context: PlayContext;
  numbered?: boolean;
  showAlbum?: boolean;
  showCover?: boolean;
  onRemove?: (row: Row) => void;
  onMove?: (row: Row, toIndex: number) => void;
  extraMeta?: (t: CatalogRow) => ReactNode;
  compact?: boolean;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  // Long lists (big playlists, Liked Songs) render only the rows near the viewport.
  const win = useWindowedList(tracks.length, compact ? 48 : 56);
  return (
    <div role="table" aria-label={context.label} aria-rowcount={tracks.length + 1} className="w-full">
      <div role="row" className={cn("hidden items-center gap-4 border-b border-line px-3 pb-2 text-xs font-medium uppercase tracking-wider text-muted md:grid", showAlbum ? "grid-cols-[2rem_minmax(0,1fr)_minmax(0,0.7fr)_6rem]" : "grid-cols-[2rem_minmax(0,1fr)_6rem]")}>
        <span role="columnheader" className="text-center">#</span>
        <span role="columnheader">Title</span>
        {showAlbum && <span role="columnheader">Album</span>}
        <span role="columnheader" className="text-right">Time</span>
      </div>
      <div ref={win.ref} className={cn("mt-1", win.enabled && "[&_.animate-rise]:animate-none")}>
        {win.before > 0 && <div aria-hidden style={{ height: win.before }} />}
        {tracks.slice(win.start, win.end).map((t, k) => { const i = win.start + k; return (
          <div
            key={t.entryId ?? `${t.id}-${i}`}
            draggable={!!onMove}
            onDragStart={() => setDrag(i)}
            onDragOver={(e) => { if (drag != null) { e.preventDefault(); setOver(i); } }}
            onDragEnd={() => { setDrag(null); setOver(null); }}
            onDrop={() => { if (drag != null && drag !== i && onMove) onMove(tracks[drag]!, i); setDrag(null); setOver(null); }}
            className={cn(over === i && drag !== i && "border-t-2 border-accent")}
          >
            {isWorldRow(t)
              ? <WorldTrackRow track={t} index={i} all={tracks} context={context} showAlbum={showAlbum} onRemove={onRemove} draggable={!!onMove} compact={compact} />
              : <TrackRow track={t} index={i} all={tracks} context={context} numbered={numbered} showAlbum={showAlbum} showCover={showCover} onRemove={onRemove} draggable={!!onMove} extraMeta={extraMeta} compact={compact} />}
          </div>
        ); })}
        {win.after > 0 && <div aria-hidden style={{ height: win.after }} />}
      </div>
    </div>
  );
}

function usePlayRow(track: Row, index: number, all: Row[], context: PlayContext) {
  const current = usePlayer((s) => s.queue[s.index]);
  const status = usePlayer((s) => s.status);
  const playTracks = usePlayer((s) => s.playTracks);
  const toggle = usePlayer((s) => s.toggle);
  const isCurrent = current?.id === rowKey(track) && (isWorldRow(track) ? current.source === track.provider : current.source === "catalog");
  const playing = isCurrent && status === "playing";
  const play = () => (isCurrent ? toggle() : playTracks(all.map(rowToPlayer), index, context));
  return { isCurrent, playing, play };
}

function WorldTrackRow({ track, index, all, context, showAlbum, onRemove, draggable, compact }: {
  track: WorldRow; index: number; all: Row[]; context: PlayContext; showAlbum: boolean; onRemove?: (r: Row) => void; draggable: boolean; compact?: boolean;
}) {
  const { isCurrent, playing, play } = usePlayRow(track, index, all, context);
  const menu = useWorldTrackMenu(track, onRemove ? [{ label: "Remove from this playlist", icon: <Trash2 />, onClick: () => onRemove(track), danger: true }] : []);
  const shown = useDisplay(`${track.provider}:${track.id}`, { title: track.title, artist: track.artist, coverUrl: track.artworkUrl });
  return (
    <div
      role="row"
      onDoubleClick={play}
      style={{ animationDelay: `${Math.min(index, 14) * 22}ms` }}
      className={cn(
        "group grid animate-rise items-center gap-3 rounded-xl px-2 transition hover:bg-white/[0.05] md:gap-4 md:px-3",
        compact ? "h-12" : "h-14",
        showAlbum ? "grid-cols-[2rem_minmax(0,1fr)_auto] md:grid-cols-[2rem_minmax(0,1fr)_minmax(0,0.7fr)_6rem]" : "grid-cols-[2rem_minmax(0,1fr)_auto] md:grid-cols-[2rem_minmax(0,1fr)_6rem]",
        isCurrent && "bg-white/[0.04]",
      )}
    >
      <div role="cell" className="relative grid h-full place-items-center text-sm tabular-nums text-muted">
        {draggable && <GripVertical className="absolute -left-2.5 size-3.5 cursor-grab opacity-0 group-hover:opacity-60" />}
        <span className={cn("group-hover:hidden", isCurrent && "text-accent")}>{playing ? <EqBars /> : index + 1}</span>
        <button aria-label={playing ? `Pause ${track.title}` : `Play ${track.title}`} onClick={play} className="hidden text-fg group-hover:block">
          {playing ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current" />}
        </button>
      </div>
      <div role="cell" className="flex min-w-0 items-center gap-3">
        <Cover src={shown.coverUrl} alt="" className={cn("shrink-0", compact ? "size-9" : "size-10")} rounded="rounded-md" />
        <div className="min-w-0">
          <button onClick={play} className={cn("block max-w-full truncate text-left text-sm font-medium", isCurrent ? "text-accent" : "text-fg")}>{shown.title}</button>
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
            <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", track.provider === "youtube" ? "bg-[#ff3b30]" : "bg-[#cc0fe0]")} />
            {worldArtistHref(track) ? <Link href={worldArtistHref(track)!} className="truncate hover:text-fg hover:underline">{shown.artist}</Link> : <span className="truncate">{shown.artist}</span>}
            {shown.edited && <EditedMark original={track} source={track.provider} />}
          </div>
        </div>
      </div>
      {showAlbum && <div role="cell" className="hidden min-w-0 truncate text-sm text-muted md:block">{PROVIDER_LABEL[track.provider]}{track.genre ? ` · ${track.genre}` : ""}</div>}
      <div role="cell" className="flex items-center justify-end gap-0.5">
        <span className="hidden w-10 text-right text-sm tabular-nums text-muted sm:inline">{track.durationMs ? formatDuration(track.durationMs) : ""}</span>
        <Menu items={menu} />
      </div>
    </div>
  );
}

function TrackRow({ track, index, all, context, numbered, showAlbum, showCover, onRemove, draggable, extraMeta, compact }: {
  track: CatalogRow; index: number; all: Row[]; context: PlayContext; numbered: boolean; showAlbum: boolean; showCover: boolean; onRemove?: (r: Row) => void; draggable: boolean; extraMeta?: (t: CatalogRow) => ReactNode; compact?: boolean;
}) {
  const { isCurrent, playing, play } = usePlayRow(track, index, all, context);
  const menu = useTrackMenu(track, onRemove ? [{ label: "Remove from this playlist", icon: <Trash2 />, onClick: () => onRemove(track), danger: true }] : []);
  const shown = useDisplay(`catalog:${track.id}`, { title: track.title, artist: track.artist.name, coverUrl: track.coverUrl });

  return (
    <div
      role="row"
      onDoubleClick={play}
      style={{ animationDelay: `${Math.min(index, 14) * 22}ms` }}
      className={cn(
        "group grid animate-rise items-center gap-3 rounded-xl px-2 transition hover:bg-white/[0.05] md:gap-4 md:px-3",
        compact ? "h-12" : "h-14",
        showAlbum ? "grid-cols-[2rem_minmax(0,1fr)_auto] md:grid-cols-[2rem_minmax(0,1fr)_minmax(0,0.7fr)_6rem]" : "grid-cols-[2rem_minmax(0,1fr)_auto] md:grid-cols-[2rem_minmax(0,1fr)_6rem]",
        isCurrent && "bg-white/[0.04]",
      )}
    >
      <div role="cell" className="relative grid h-full place-items-center text-sm tabular-nums text-muted">
        {draggable && <GripVertical className="absolute -left-2.5 size-3.5 cursor-grab opacity-0 group-hover:opacity-60" />}
        <span className={cn("group-hover:hidden", isCurrent && "text-accent")}>{playing ? <EqBars /> : numbered ? track.trackNumber : index + 1}</span>
        <button aria-label={playing ? `Pause ${track.title}` : `Play ${track.title}`} onClick={play} className="hidden text-fg group-hover:block">
          {playing ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current" />}
        </button>
      </div>
      <div role="cell" className="flex min-w-0 items-center gap-3">
        {showCover && <Cover src={shown.coverUrl} alt="" className={cn("shrink-0", compact ? "size-9" : "size-10")} rounded="rounded-md" />}
        <div className="min-w-0">
          <button onClick={play} className={cn("block max-w-full truncate text-left text-sm font-medium", isCurrent ? "text-accent" : "text-fg")}>{shown.title}</button>
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
            {track.explicit && <span className="rounded-sm bg-muted/30 px-1 text-[9px] font-bold text-fg">E</span>}
            <Link href={`/artist/${track.artist.slug}`} className="truncate hover:text-fg hover:underline">{shown.artist}</Link>
            {shown.edited && <EditedMark original={{ title: track.title, artist: track.artist.name }} source="catalog" />}
            {extraMeta?.(track)}
          </div>
        </div>
      </div>
      {showAlbum && (
        <div role="cell" className="hidden min-w-0 text-sm text-muted md:block">
          {track.album ? <Link href={`/album/${track.album.slug}`} className="truncate hover:text-fg hover:underline">{track.album.title}</Link> : "—"}
        </div>
      )}
      <div role="cell" className="flex items-center justify-end gap-0.5">
        <LikeButton track={track} className="md:opacity-0 md:group-hover:opacity-100 data-[liked=true]:opacity-100" />
        <span className="hidden w-10 text-right text-sm tabular-nums text-muted sm:inline">{formatDuration(track.durationMs)}</span>
        <Menu items={menu} />
      </div>
    </div>
  );
}

// ── Cards ────────────────────────────────────────────────────────
export function PlayFab({ onClick, playing, className, size = "md", disabled }: { onClick: () => void; playing?: boolean; className?: string; size?: "md" | "lg"; disabled?: boolean }) {
  return (
    <button
      aria-label={playing ? "Pause" : "Play"}
      disabled={disabled}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClick(); }}
      className={cn("grid place-items-center rounded-full bg-accent disabled:cursor-wait disabled:opacity-50 text-accent-fg shadow-lg shadow-black/40 transition hover:scale-105 active:scale-95", size === "lg" ? "size-14" : "size-11", className)}
    >
      {playing ? <Pause className={cn("fill-current", size === "lg" ? "size-6" : "size-5")} /> : <Play className={cn("translate-x-[1px] fill-current", size === "lg" ? "size-6" : "size-5")} />}
    </button>
  );
}

export function MediaCard({ href, cover, title, subtitle, round, onPlay, badge, className }: { href: string; cover: string; title: string; subtitle?: ReactNode; round?: boolean; onPlay?: () => void; badge?: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cn("group block w-40 shrink-0 snap-start rounded-2xl p-2.5 transition duration-300 hover:bg-white/[0.06] sm:w-44", className)}>
      <div className="relative transition-transform duration-300 ease-out group-hover:-translate-y-1">
        <Cover src={cover} alt={title} className={cn("aspect-square w-full shadow-lg shadow-black/30 transition-shadow duration-300 group-hover:shadow-2xl group-hover:shadow-black/50 [&_img]:transition-transform [&_img]:duration-500 [&_img]:ease-out group-hover:[&_img]:scale-[1.06]", round && "!rounded-full")} rounded={round ? "rounded-full" : "rounded-xl"} />
        {onPlay && <PlayFab onClick={onPlay} className="absolute bottom-2 right-2 translate-y-3 scale-90 opacity-0 transition duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:translate-y-0 group-hover:scale-100 group-hover:opacity-100 focus-visible:opacity-100" />}
        {badge && <div className="absolute left-2 top-2">{badge}</div>}
      </div>
      <div className={cn("mt-3 space-y-0.5", round && "text-center")}>
        <p className="truncate text-sm font-semibold">{title}</p>
        {subtitle && <div className="line-clamp-2 text-xs text-muted">{subtitle}</div>}
      </div>
    </Link>
  );
}

export function AlbumCard({ album, onPlay }: { album: AlbumDTO; onPlay?: () => void }) {
  return <MediaCard href={`/album/${album.slug}`} cover={album.coverUrl} title={album.title} subtitle={<>{new Date(album.releaseDate).getFullYear()} · {album.artist.name}</>} onPlay={onPlay} />;
}

export function ArtistCard({ artist }: { artist: ArtistDTO }) {
  return (
    <MediaCard href={`/artist/${artist.slug}`} cover={artist.imageUrl} title={artist.name} round subtitle={<span className="inline-flex items-center gap-1">{artist.verified && <BadgeCheck className="size-3.5 text-accent" />}Artist</span>} />
  );
}

export function PlaylistCard({ playlist, onPlay }: { playlist: PlaylistDTO; onPlay?: () => void }) {
  return (
    <MediaCard
      href={`/playlist/${playlist.id}`}
      cover={playlist.coverUrl}
      title={playlist.title}
      subtitle={playlist.description || `By ${playlist.owner.displayName}`}
      onPlay={onPlay}
      badge={playlist.isSmart ? <Badge tone="accent">Smart</Badge> : undefined}
    />
  );
}

/** Compact "quick pick" tile used on Home. */
export function QuickTile({ href, cover, title, onPlay, playing }: { href: string; cover: string; title: string; onPlay: () => void; playing?: boolean }) {
  return (
    <Link href={href} className="group flex h-14 animate-rise items-center gap-3 overflow-hidden rounded-xl bg-white/[0.06] pr-2 transition duration-300 hover:bg-white/[0.11] hover:shadow-lg hover:shadow-black/30 sm:h-16">
      <Cover src={cover} alt="" className="h-full aspect-square shrink-0" rounded="rounded-none" />
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</span>
      <PlayFab onClick={onPlay} playing={playing} className="size-9 scale-75 opacity-0 shadow-none transition duration-300 group-hover:scale-100 group-hover:opacity-100 [&>svg]:size-4" />
    </Link>
  );
}
