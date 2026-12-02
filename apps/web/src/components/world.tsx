"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Building blocks for the world catalog (Audius + YouTube): track rows, cards and the save hook.

import { formatDuration, worldArtistHref, type ExternalItemDTO, type WorldPlaylistDTO, type WorldTrackDTO } from "@openfy/shared";
import { BadgeCheck, Bookmark, BookmarkCheck, Pause, Play } from "lucide-react";
import Link from "next/link";
import { ProviderDot } from "@/components/embed-dock";
import { EqBars, MediaCard, Menu, PlayFab } from "@/components/music";
import { useWorldTrackMenu } from "@/components/world-menu";
import { Cover, IconButton, Section, Shelf, cn } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { useDisplay } from "@/lib/mods";
import { EditedMark } from "@/components/mods";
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

export function WorldTrackList({ tracks, context, numbered, showGenre, startAt = 0, all, notes }: {
  tracks: WorldTrackDTO[]; context: PlayContext; numbered?: boolean; showGenre?: boolean;
  /** Index of the first row within `all` (for numbering and for playing on from the full list). */
  startAt?: number; all?: WorldTrackDTO[];
  /** Short explanation per song (by `worldKey`), e.g. why it was recommended. */
  notes?: Map<string, string>;
}) {
  const { keys, save } = useWorldSaves();
  return (
    <div role="list" className="@container space-y-0.5">
      {tracks.map((t, i) => <WorldListRow key={worldKey(t)} t={t} i={i + startAt} tracks={all ?? tracks} context={context} numbered={numbered} showGenre={showGenre} note={notes?.get(worldKey(t))} saved={keys.has(worldKey(t))} onSave={() => void save(t)} />)}
    </div>
  );
}

function WorldListRow({ t, i, tracks, context, numbered, showGenre, note, saved, onSave }: {
  t: WorldTrackDTO; i: number; tracks: WorldTrackDTO[]; context: PlayContext; numbered?: boolean; showGenre?: boolean; note?: string; saved: boolean; onSave: () => void;
}) {
  const { isCurrent, isPlaying, play } = usePlayWorld();
  const menu = useWorldTrackMenu(t);
  const cur = isCurrent(t);
  const playing = isPlaying(t);
  const shown = useDisplay(worldKey(t), { title: t.title, artist: t.artist, coverUrl: t.artworkUrl });
  return (
    <div
      role="listitem"
      onDoubleClick={() => play(tracks, i, context)}
      className={cn("group flex animate-rise items-center gap-3 rounded-xl p-2 transition hover:bg-white/[0.05]", cur && "bg-white/[0.04]")}
      style={{ animationDelay: `${Math.min(i, 14) * 25}ms` }}
    >
      {numbered && <span className={cn("hidden w-6 shrink-0 text-right text-sm tabular-nums @xs:block", cur ? "text-accent" : "text-muted")}>{i + 1}</span>}
      <button onClick={() => play(tracks, i, context)} aria-label={playing ? `Pause ${t.title}` : `Play ${t.title}`} className="relative shrink-0">
        <Cover src={shown.coverUrl} alt="" className="aspect-square h-12 transition-transform duration-300 group-hover:scale-[1.04]" rounded="rounded-lg" />
        <span className={cn("absolute inset-0 grid place-items-center rounded-lg bg-black/50 transition", playing ? "opacity-100" : "opacity-0 group-hover:opacity-100")}>
          {playing ? <><EqBars className="group-hover:hidden" /><Pause className="hidden size-4 fill-current group-hover:block" /></> : <Play className="size-4 fill-current" />}
        </span>
      </button>
      <div className="min-w-0 flex-1">
        <button onClick={() => play(tracks, i, context)} className={cn("block max-w-full truncate text-left text-sm font-medium", cur ? "text-accent" : "text-fg")}>{shown.title}</button>
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
          <ProviderDot provider={t.provider} />
          {worldArtistHref(t) ? <Link href={worldArtistHref(t)!} className="truncate hover:text-fg hover:underline">{shown.artist}</Link> : <span className="truncate">{shown.artist}</span>}
          {shown.edited && <EditedMark original={t} source={t.provider} />}
          {showGenre && t.genre && !note && <span className="hidden truncate @lg:inline">· {t.genre}</span>}
          {note && <span className="hidden truncate text-accent/90 @md:inline">· {note}</span>}
        </p>
      </div>
      {t.plays != null && <span className="hidden w-20 shrink-0 text-right text-xs tabular-nums text-muted @xl:block" title={`${t.plays.toLocaleString("en")} plays`}>{formatCount(t.plays)} plays</span>}
      <span className="hidden w-12 shrink-0 text-right text-xs tabular-nums text-muted @sm:block">{t.durationMs ? formatDuration(t.durationMs) : ""}</span>
      <div className="flex shrink-0 items-center gap-0.5">
        <IconButton label={saved ? "Saved to your library" : "Save to your library"} size="sm" className={cn(saved && "!text-accent")} disabled={saved} onClick={onSave}>
          {saved ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
        </IconButton>
        <Menu items={menu} />
      </div>
    </div>
  );
}

/** Square song card that plays the track when clicked. */
export function WorldTrackCard({ list, index, context, note }: { list: WorldTrackDTO[]; index: number; context: PlayContext; note?: string }) {
  const { isPlaying, isCurrent, play } = usePlayWorld();
  const t = list[index]!;
  return (
    <div className="group w-40 shrink-0 snap-start rounded-2xl p-2.5 transition duration-300 hover:bg-white/[0.06] sm:w-44">
      <button onClick={() => play(list, index, context)} aria-label={isPlaying(t) ? `Pause ${t.title}` : `Play ${t.title}`} className="relative block w-full text-left transition-transform duration-300 ease-out group-hover:-translate-y-1">
        <Cover src={t.artworkUrl} alt="" className={cn("w-full shadow-lg shadow-black/30 transition-shadow duration-300 group-hover:shadow-2xl group-hover:shadow-black/50 [&_img]:transition-transform [&_img]:duration-500 group-hover:[&_img]:scale-[1.06] aspect-square")} rounded="rounded-xl" />
        <span className="absolute bottom-2 right-2 grid size-11 translate-y-3 scale-90 place-items-center rounded-full bg-accent text-accent-fg opacity-0 shadow-lg shadow-black/40 transition duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:translate-y-0 group-hover:scale-100 group-hover:opacity-100">
          {isPlaying(t) ? <Pause className="size-5 fill-current" /> : <Play className="size-5 translate-x-[1px] fill-current" />}
        </span>
        {isCurrent(t) && <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-1"><EqBars /></span>}
      </button>
      <div className="mt-3 space-y-0.5">
        <p className={cn("truncate text-sm font-semibold", isCurrent(t) && "text-accent")}>{t.title}</p>
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
          <ProviderDot provider={t.provider} />
          {worldArtistHref(t) ? <Link href={worldArtistHref(t)!} className="truncate hover:text-fg hover:underline">{t.artist}</Link> : <span className="truncate">{t.artist}</span>}
        </p>
        {note && <p className="line-clamp-2 text-[11px] leading-snug text-accent/90">{note}</p>}
      </div>
    </div>
  );
}

export async function playWorldPlaylist(id: string, name: string) {
  try {
    const { tracks } = await api<{ tracks: WorldTrackDTO[] }>(`world/playlist/${id}`);
    if (!tracks.length) return toast.info("None of this playlist's tracks can be streamed.");
    usePlayer.getState().playTracks(tracks.map(fromWorld), 0, { type: "world-playlist", id, label: name, href: `/world/playlist/${id}` });
  } catch (e) {
    toast.error(e);
  }
}

export function WorldPlaylistCard({ playlist }: { playlist: WorldPlaylistDTO }) {
  const playNow = () => playWorldPlaylist(playlist.id, playlist.name);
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

export function WorldArtistCard({ artist }: { artist: { id: string; name: string; avatarUrl: string; followers: number; verified: boolean; provider?: "audius" | "youtube" } }) {
  return (
    <MediaCard
      href={worldArtistHref({ provider: artist.provider ?? "audius", artistId: artist.id })!}
      cover={artist.avatarUrl}
      round
      title={artist.name}
      subtitle={artist.provider === "youtube" && !artist.followers
        ? "YouTube Music artist"
        : <span className="inline-flex items-center gap-1">{artist.verified && <BadgeCheck className="size-3.5 text-accent" aria-label="Verified" />}{formatCount(artist.followers)} followers</span>}
    />
  );
}

/** Follow state + toggle for an Audius artist. */
export function useWorldFollow(artistId: string, provider: "audius" | "youtube" = "audius") {
  const { me } = useMe();
  const guard = useRequireAuth();
  const follows = useApi<{ items: { artistId: string; provider: string }[] }>(me ? "world/follows" : null);
  const following = !!follows.data?.items.some((f) => f.artistId === artistId && f.provider === provider);
  const toggle = guard(async () => {
    try {
      await api(`world/follows/${encodeURIComponent(artistId)}?provider=${provider}`, { method: following ? "DELETE" : "PUT" });
      await follows.mutate();
      toast.success(following ? "Unfollowed" : "Following — their new tracks will show up on your home page");
    } catch (e) {
      toast.error(e);
    }
  }, "Sign in to follow artists");
  return { following, toggle };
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

export interface WorldChart { region: string; tracks: WorldTrackDTO[] }

const chartRegionName = (r: string) => {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(r) ?? r; } catch { return r; }
};

/** Other countries' YouTube Music charts, one shelf each. */
export function WorldCharts({ charts, limit = 20 }: { charts: WorldChart[]; limit?: number }) {
  return (
    <>
      {charts.map((c) => {
        const ctx = { type: "world-chart", id: `youtube:${c.region}`, label: `Top songs · ${chartRegionName(c.region)}`, href: "/world" };
        return (
          <Section key={c.region} title={`Top in ${chartRegionName(c.region)}`} subtitle="YouTube Music" action={<PlayAll tracks={c.tracks} context={ctx} className="!size-11" />}>
            <Shelf>{c.tracks.slice(0, limit).map((t, i) => <WorldTrackCard key={t.id} list={c.tracks} index={i} context={ctx} />)}</Shelf>
          </Section>
        );
      })}
    </>
  );
}
