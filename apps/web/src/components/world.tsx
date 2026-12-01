"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Building blocks for the world catalog (Audius + YouTube): track rows, cards and the save hook.

import { PROVIDER_LABEL, formatDuration, type ExternalItemDTO, type WorldPlaylistDTO, type WorldTrackDTO } from "@openfy/shared";
import { BadgeCheck, Bookmark, BookmarkCheck, ExternalLink, ListEnd, Pause, Play } from "lucide-react";
import Link from "next/link";
import { ProviderDot } from "@/components/embed-dock";
import { EqBars, MediaCard, PlayFab } from "@/components/music";
import { Cover, IconButton, cn } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { fromWorld, usePlayer, type PlayContext } from "@/lib/player";
import { useMe, useRequireAuth } from "@/lib/session";
import { toast } from "@/lib/toast";

export const worldKey = (t: Pick<WorldTrackDTO, "provider" | "id">) => `${t.provider}:${t.id}`;

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
export const formatCount = (n: number | null | undefined) => (n == null ? "" : compact.format(n));

/** Saved-state + save action, backed by the user's external library (/me/external). */
export function useWorldSaves() {
  const { me } = useMe();
  const guard = useRequireAuth();
  const saved = useApi<{ items: ExternalItemDTO[] }>(me ? "me/external" : null);
  const keys = new Set((saved.data?.items ?? []).map((i) => `${i.provider}:${i.externalId}`));
  const save = (t: WorldTrackDTO) =>
    guard(async () => {
      try {
        await api("me/external", { body: { url: t.url } });
        await saved.mutate();
        toast.success(`Saved "${t.title}"`);
      } catch (e) {
        toast.error(e);
      }
    }, "Sign in to save tracks")();
  return { keys, save };
}

/** Plays `list` from `index`, or toggles if that entry is already current. */
export function usePlayWorld() {
  const current = usePlayer((s) => s.queue[s.index]);
  const status = usePlayer((s) => s.status);
  const playTracks = usePlayer((s) => s.playTracks);
  const toggle = usePlayer((s) => s.toggle);
  return {
    isCurrent: (t: WorldTrackDTO) => current?.id === worldKey(t),
    isPlaying: (t: WorldTrackDTO) => current?.id === worldKey(t) && status === "playing",
    play: (list: WorldTrackDTO[], index: number, context: PlayContext) => {
      const t = list[index];
      if (!t) return;
      if (current?.id === worldKey(t)) toggle();
      else playTracks(list.map(fromWorld), index, context);
    },
  };
}

export function WorldTrackList({ tracks, context, numbered, showGenre }: { tracks: WorldTrackDTO[]; context: PlayContext; numbered?: boolean; showGenre?: boolean }) {
  const { isCurrent, isPlaying, play } = usePlayWorld();
  const { keys, save } = useWorldSaves();
  const addToQueue = usePlayer((s) => s.addToQueue);
  return (
    <div role="list" className="space-y-0.5">
      {tracks.map((t, i) => {
        const cur = isCurrent(t);
        const playing = isPlaying(t);
        const isSaved = keys.has(worldKey(t));
        return (
          <div
            role="listitem"
            key={worldKey(t)}
            className={cn("group flex animate-rise items-center gap-3 rounded-xl p-2 transition hover:bg-white/[0.05]", cur && "bg-white/[0.04]")}
            style={{ animationDelay: `${Math.min(i, 14) * 25}ms` }}
          >
            {numbered && <span className={cn("hidden w-6 shrink-0 text-right text-sm tabular-nums sm:block", cur ? "text-accent" : "text-muted")}>{i + 1}</span>}
            <button onClick={() => play(tracks, i, context)} aria-label={playing ? `Pause ${t.title}` : `Play ${t.title}`} className="relative shrink-0">
              <Cover src={t.artworkUrl} alt="" className={cn("h-12", t.provider === "youtube" ? "aspect-video" : "aspect-square")} rounded="rounded-lg" />
              <span className={cn("absolute inset-0 grid place-items-center rounded-lg bg-black/50 transition", playing ? "opacity-100" : "opacity-0 group-hover:opacity-100")}>
                {playing ? <><EqBars className="group-hover:hidden" /><Pause className="hidden size-4 fill-current group-hover:block" /></> : <Play className="size-4 fill-current" />}
              </span>
            </button>
            <div className="min-w-0 flex-1">
              <button onClick={() => play(tracks, i, context)} className={cn("block max-w-full truncate text-left text-sm font-medium", cur ? "text-accent" : "text-fg")}>{t.title}</button>
              <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
                <ProviderDot provider={t.provider} />
                {t.artistId ? <Link href={`/world/artist/${t.artistId}`} className="truncate hover:text-fg hover:underline">{t.artist}</Link> : <span className="truncate">{t.artist}</span>}
                {showGenre && t.genre && <span className="hidden truncate md:inline">· {t.genre}</span>}
              </p>
            </div>
            {t.plays != null && <span className="hidden w-20 shrink-0 text-right text-xs tabular-nums text-muted lg:block" title={`${t.plays.toLocaleString("en")} plays`}>{formatCount(t.plays)} plays</span>}
            <span className="hidden w-12 shrink-0 text-right text-xs tabular-nums text-muted sm:block">{t.durationMs ? formatDuration(t.durationMs) : ""}</span>
            <div className="flex shrink-0 items-center gap-0.5">
              <IconButton label="Add to queue" size="sm" onClick={() => { addToQueue([fromWorld(t)]); toast.info("Added to queue"); }}><ListEnd className="size-4" /></IconButton>
              <IconButton label={isSaved ? "Saved to your library" : "Save to your library"} size="sm" className={cn(isSaved && "!text-accent")} disabled={isSaved} onClick={() => void save(t)}>
                {isSaved ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
              </IconButton>
              <a href={t.url} target="_blank" rel="noopener noreferrer" aria-label={`Open on ${PROVIDER_LABEL[t.provider]}`} title={`Open on ${PROVIDER_LABEL[t.provider]}`} className="hidden size-8 place-items-center rounded-full text-muted transition hover:bg-white/5 hover:text-fg sm:grid">
                <ExternalLink className="size-4" />
              </a>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Square (Audius) or 16:9 (YouTube) card that plays the track when clicked. */
export function WorldTrackCard({ list, index, context }: { list: WorldTrackDTO[]; index: number; context: PlayContext }) {
  const { isPlaying, isCurrent, play } = usePlayWorld();
  const t = list[index]!;
  const yt = t.provider === "youtube";
  return (
    <div className={cn("group w-40 shrink-0 snap-start rounded-2xl p-2.5 transition duration-300 hover:bg-white/[0.06] sm:w-44", yt && "w-64 sm:w-72")}>
      <button onClick={() => play(list, index, context)} aria-label={isPlaying(t) ? `Pause ${t.title}` : `Play ${t.title}`} className="relative block w-full text-left transition-transform duration-300 ease-out group-hover:-translate-y-1">
        <Cover src={t.artworkUrl} alt="" className={cn("w-full shadow-lg shadow-black/30 transition-shadow duration-300 group-hover:shadow-2xl group-hover:shadow-black/50 [&_img]:transition-transform [&_img]:duration-500 group-hover:[&_img]:scale-[1.06]", yt ? "aspect-video" : "aspect-square")} rounded="rounded-xl" />
        <span className="absolute bottom-2 right-2 grid size-11 translate-y-3 scale-90 place-items-center rounded-full bg-accent text-accent-fg opacity-0 shadow-lg shadow-black/40 transition duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:translate-y-0 group-hover:scale-100 group-hover:opacity-100">
          {isPlaying(t) ? <Pause className="size-5 fill-current" /> : <Play className="size-5 translate-x-[1px] fill-current" />}
        </span>
        {isCurrent(t) && <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-1"><EqBars /></span>}
      </button>
      <div className="mt-3 space-y-0.5">
        <p className={cn("truncate text-sm font-semibold", isCurrent(t) && "text-accent")}>{t.title}</p>
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
          <ProviderDot provider={t.provider} />
          {t.artistId ? <Link href={`/world/artist/${t.artistId}`} className="truncate hover:text-fg hover:underline">{t.artist}</Link> : <span className="truncate">{t.artist}</span>}
        </p>
      </div>
    </div>
  );
}

export function WorldPlaylistCard({ playlist }: { playlist: WorldPlaylistDTO }) {
  const playTracks = usePlayer((s) => s.playTracks);
  const playNow = async () => {
    try {
      const { tracks } = await api<{ tracks: WorldTrackDTO[] }>(`world/playlist/${playlist.id}`);
      if (!tracks.length) return toast.info("None of this playlist's tracks can be streamed.");
      playTracks(tracks.map(fromWorld), 0, { type: "world-playlist", id: playlist.id, label: playlist.name, href: `/world/playlist/${playlist.id}` });
    } catch (e) {
      toast.error(e);
    }
  };
  return (
    <MediaCard
      href={`/world/playlist/${playlist.id}`}
      cover={playlist.artworkUrl}
      title={playlist.name}
      subtitle={<>{playlist.isAlbum ? "Album" : "Playlist"} · {playlist.owner.name}</>}
      onPlay={() => void playNow()}
    />
  );
}

export function WorldArtistCard({ artist }: { artist: { id: string; name: string; avatarUrl: string; followers: number; verified: boolean } }) {
  return (
    <MediaCard
      href={`/world/artist/${artist.id}`}
      cover={artist.avatarUrl}
      round
      title={artist.name}
      subtitle={<span className="inline-flex items-center gap-1">{artist.verified && <BadgeCheck className="size-3.5 text-accent" aria-label="Verified" />}{formatCount(artist.followers)} followers</span>}
    />
  );
}

/** Big "play all" button for a list of world tracks. */
export function PlayAll({ tracks, context, className }: { tracks: WorldTrackDTO[]; context: PlayContext; className?: string }) {
  const current = usePlayer((s) => s.queue[s.index]);
  const status = usePlayer((s) => s.status);
  const ctx = usePlayer((s) => s.context);
  const playTracks = usePlayer((s) => s.playTracks);
  const toggle = usePlayer((s) => s.toggle);
  const active = !!current && ctx?.type === context.type && ctx?.id === context.id && tracks.some((t) => worldKey(t) === current.id);
  return (
    <PlayFab
      size="lg"
      className={className}
      disabled={!tracks.length}
      playing={active && status === "playing"}
      onClick={() => (active ? toggle() : playTracks(tracks.map(fromWorld), 0, context))}
    />
  );
}
