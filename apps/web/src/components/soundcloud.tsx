"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// SoundCloud in OpenFy: result rows, cards, attribution and the "not configured" state.
// Attribution (SoundCloud's API terms): every song credits its uploader, links to its page on
// soundcloud.com, and screens showing SoundCloud data carry the official "Powered by SoundCloud"
// logo (unaltered, white on #121212, linking to soundcloud.com). Songs play only in SoundCloud's
// official widget and only in SoundCloud-only sessions.
import { formatDuration, type ExternalItemDTO, type SoundCloudPlaylistDTO, type SoundCloudTrackDTO, type SoundCloudUserDTO } from "@openfy/shared";
import { Bookmark, BookmarkCheck, ExternalLink, Heart, Link2, ListEnd, ListPlus, Lock, Pause, PencilLine, Play, Radio, Search, Settings2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { EqBars, MediaCard, Menu, type MenuItem } from "@/components/music";
import { Cover, IconButton, cn } from "@/components/ui";
import { formatCount } from "@/components/world";
import { api, useApi } from "@/lib/api";
import { useMods } from "@/lib/mods";
import { fromSoundCloud, usePlayer, type PlayContext } from "@/lib/player";
import { soundCloudSearchUrl, useProviders } from "@/lib/providers";
import { useMe, useRequireAuth } from "@/lib/session";
import { toast } from "@/lib/toast";

export const SC_ORANGE = "#ff5500";

/** The official "Powered by SoundCloud" logo, served by SoundCloud's developer site. */
export function PoweredBySoundCloud({ className }: { className?: string }) {
  return (
    <a href="https://soundcloud.com" target="_blank" rel="noopener noreferrer" className={cn("inline-flex shrink-0 items-center rounded-md bg-[#121212] px-2 py-1.5 ring-1 ring-white/10 transition hover:ring-white/25", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="https://developers.soundcloud.com/assets/powered_by_white-cb0be93e8957a85e0d0efa7cf468e8cc16b69fc04a028c28786f104ab8cdb6e6.png"
        srcSet="https://developers.soundcloud.com/assets/powered_by_large_white-aaa2542e4c109e96250f08736d619378067753314e3ad9f8c32565562c62bdd1.png 2x"
        alt="Powered by SoundCloud"
        width={160}
        height={14}
        className="h-[14px] w-[160px]"
      />
    </a>
  );
}

/** Small source label in SoundCloud orange. */
export function SoundCloudTag({ className }: { className?: string }) {
  return <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full bg-[#ff5500]/15 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-[#ff7a33]", className)}>SoundCloud</span>;
}

const trackKey = (t: SoundCloudTrackDTO) => `soundcloud:${t.id}`;

/** Saved state + save action (the OpenFy library keeps a link to the song, via SoundCloud's oEmbed). */
export function useSoundCloudSaves() {
  const { me } = useMe();
  const guard = useRequireAuth();
  const saved = useApi<{ items: ExternalItemDTO[] }>(me ? "me/external" : null);
  const keys = new Set((saved.data?.items ?? []).map((i) => `${i.provider}:${i.externalId}`));
  const save = (t: SoundCloudTrackDTO) =>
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

export function usePlaySoundCloud() {
  const current = usePlayer((s) => s.queue[s.index]);
  const status = usePlayer((s) => s.status);
  const playTracks = usePlayer((s) => s.playTracks);
  const toggle = usePlayer((s) => s.toggle);
  return {
    isCurrent: (t: SoundCloudTrackDTO) => current?.id === trackKey(t),
    isPlaying: (t: SoundCloudTrackDTO) => current?.id === trackKey(t) && status === "playing",
    play: (list: SoundCloudTrackDTO[], index: number, context: PlayContext) => {
      const t = list[index];
      if (!t) return;
      if (t.access === "blocked") { toast.info("SoundCloud doesn't allow this track to play outside its site. Open it on SoundCloud."); return; }
      if (current?.id === trackKey(t)) { toggle(); return; }
      const playable = list.filter((x) => x.access !== "blocked");
      playTracks(playable.map(fromSoundCloud), playable.indexOf(t), context);
    },
  };
}

function useSoundCloudMenu(t: SoundCloudTrackDTO): MenuItem[] {
  const addToQueue = usePlayer((s) => s.addToQueue);
  const startRadio = usePlayer((s) => s.startRadio);
  const { soundcloud } = useProviders();
  const router = useRouter();
  return [
    { label: "Play next", icon: <ListPlus />, onClick: () => addToQueue([fromSoundCloud(t)], "next"), hidden: t.access === "blocked" },
    { label: "Add to queue", icon: <ListEnd />, onClick: () => addToQueue([fromSoundCloud(t)], "end"), hidden: t.access === "blocked" },
    { label: "Start SoundCloud radio", icon: <Radio />, onClick: () => void startRadio({ type: "soundcloud", id: t.urn, label: `${t.title} Radio` }), hidden: !soundcloud.search },
    { label: `Go to ${t.uploader.username}`, icon: <Link2 />, onClick: () => { if (t.uploader.urn) router.push(`/soundcloud/creator/${encodeURIComponent(t.uploader.urn)}`); else window.open(t.uploader.url, "_blank", "noopener,noreferrer"); }, hidden: !t.uploader.urn && !t.uploader.url },
    { label: "Customize display…", icon: <PencilLine />, onClick: () => useMods.getState().edit({ key: `soundcloud:${t.id}`, title: t.title, artist: t.artist, coverUrl: t.artworkUrl, source: "soundcloud" }) },
    { label: "Open on SoundCloud", icon: <ExternalLink />, onClick: () => window.open(t.url, "_blank", "noopener,noreferrer") },
  ];
}

function Access({ t }: { t: SoundCloudTrackDTO }) {
  if (t.access === "preview") return <span className="rounded bg-amber-400/15 px-1.5 py-px text-[10px] font-semibold text-amber-300" title="SoundCloud only allows a short preview of this track outside its site">Preview</span>;
  if (t.access === "blocked") return <span className="inline-flex items-center gap-1 rounded bg-white/10 px-1.5 py-px text-[10px] font-semibold text-muted" title="Not playable outside SoundCloud"><Lock className="size-2.5" />SoundCloud only</span>;
  return null;
}

/** Credit line: the credited artist, and the uploader when someone else uploaded it. */
function Credit({ t }: { t: SoundCloudTrackDTO }) {
  const uploader = t.uploader.urn
    ? <Link href={`/soundcloud/creator/${encodeURIComponent(t.uploader.urn)}`} className="truncate hover:text-fg hover:underline">{t.uploader.username}</Link>
    : <a href={t.uploader.url || t.url} target="_blank" rel="noopener noreferrer" className="truncate hover:text-fg hover:underline">{t.uploader.username}</a>;
  return t.artist !== t.uploader.username ? <span className="flex min-w-0 items-center gap-1"><span className="truncate">{t.artist}</span><span className="shrink-0">· uploaded by</span>{uploader}</span> : uploader;
}

export function SoundCloudTrackList({ tracks, context, numbered, startAt = 0 }: { tracks: SoundCloudTrackDTO[]; context: PlayContext; numbered?: boolean; startAt?: number }) {
  const { keys, save } = useSoundCloudSaves();
  return (
    <div role="list" className="@container space-y-0.5">
      {tracks.map((t, i) => <Row key={t.urn} t={t} i={i + startAt} list={tracks} context={context} numbered={numbered} saved={keys.has(trackKey(t))} onSave={() => void save(t)} />)}
    </div>
  );
}

function Row({ t, i, list, context, numbered, saved, onSave }: { t: SoundCloudTrackDTO; i: number; list: SoundCloudTrackDTO[]; context: PlayContext; numbered?: boolean; saved: boolean; onSave: () => void }) {
  const { isCurrent, isPlaying, play } = usePlaySoundCloud();
  const menu = useSoundCloudMenu(t);
  const cur = isCurrent(t);
  const playing = isPlaying(t);
  const blocked = t.access === "blocked";
  return (
    <div
      role="listitem"
      onDoubleClick={() => play(list, list.indexOf(t), context)}
      className={cn("group flex animate-rise items-center gap-3 rounded-xl p-2 transition hover:bg-[#ff5500]/[0.07]", cur && "bg-[#ff5500]/[0.08]")}
      style={{ animationDelay: `${Math.min(i, 14) * 25}ms` }}
    >
      {numbered && <span className={cn("hidden w-6 shrink-0 text-right text-sm tabular-nums @xs:block", cur ? "text-[#ff7a33]" : "text-muted")}>{i + 1}</span>}
      <button onClick={() => play(list, list.indexOf(t), context)} aria-label={blocked ? `${t.title} can't play here` : playing ? `Pause ${t.title}` : `Play ${t.title}`} className="relative shrink-0">
        <Cover src={t.artworkUrl || `/api/v1/art/album/${encodeURIComponent(t.urn)}`} alt="" className={cn("aspect-square h-12 transition-transform duration-300 group-hover:scale-[1.04]", blocked && "opacity-50")} rounded="rounded-lg" />
        <span className={cn("absolute inset-0 grid place-items-center rounded-lg bg-black/50 transition", playing ? "opacity-100" : "opacity-0 group-hover:opacity-100")}>
          {blocked ? <Lock className="size-4" /> : playing ? <><EqBars className="group-hover:hidden" /><Pause className="hidden size-4 fill-current group-hover:block" /></> : <Play className="size-4 fill-current" />}
        </span>
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <button onClick={() => play(list, list.indexOf(t), context)} className={cn("block min-w-0 truncate text-left text-sm font-medium", cur ? "text-[#ff7a33]" : "text-fg", blocked && "text-muted")}>{t.title}</button>
          <Access t={t} />
        </div>
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
          <span aria-hidden className="inline-block size-2 shrink-0 rounded-full bg-[#ff5500]" />
          <Credit t={t} />
          {t.genre && <span className="hidden shrink-0 @lg:inline">· {t.genre}</span>}
        </p>
      </div>
      {t.plays != null && <span className="hidden w-20 shrink-0 text-right text-xs tabular-nums text-muted @xl:block" title={`${t.plays.toLocaleString("en")} plays on SoundCloud`}>{formatCount(t.plays)} plays</span>}
      {t.likes != null && <span className="hidden w-16 shrink-0 items-center justify-end gap-1 text-xs tabular-nums text-muted @2xl:flex" title={`${t.likes.toLocaleString("en")} likes on SoundCloud`}><Heart className="size-3" />{formatCount(t.likes)}</span>}
      <span className="hidden w-12 shrink-0 text-right text-xs tabular-nums text-muted @sm:block">{t.durationMs ? formatDuration(t.durationMs) : ""}</span>
      <div className="flex shrink-0 items-center gap-0.5">
        <IconButton label={saved ? "Saved to your library" : "Save to your library"} size="sm" className={cn(saved && "!text-[#ff7a33]")} disabled={saved} onClick={onSave}>
          {saved ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
        </IconButton>
        <a href={t.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${t.title} on SoundCloud`} title="Open on SoundCloud" className="hidden size-8 place-items-center rounded-full text-muted transition hover:bg-white/10 hover:text-fg @md:grid">
          <ExternalLink className="size-4" />
        </a>
        <Menu items={menu} />
      </div>
    </div>
  );
}

export function SoundCloudTrackCard({ list, index, context }: { list: SoundCloudTrackDTO[]; index: number; context: PlayContext }) {
  const { isPlaying, isCurrent, play } = usePlaySoundCloud();
  const t = list[index]!;
  return (
    <div className="group w-40 shrink-0 snap-start rounded-2xl p-2.5 transition duration-300 hover:bg-[#ff5500]/[0.07] sm:w-44">
      <button onClick={() => play(list, index, context)} aria-label={isPlaying(t) ? `Pause ${t.title}` : `Play ${t.title}`} className="relative block w-full text-left transition-transform duration-300 ease-out group-hover:-translate-y-1">
        <Cover src={t.artworkUrl || `/api/v1/art/album/${encodeURIComponent(t.urn)}`} alt="" className="aspect-square w-full shadow-lg shadow-black/30 transition-shadow duration-300 group-hover:shadow-2xl group-hover:shadow-black/50" rounded="rounded-xl" />
        <span className="absolute bottom-2 right-2 grid size-11 translate-y-3 scale-90 place-items-center rounded-full bg-[#ff5500] text-white opacity-0 shadow-lg shadow-black/40 transition duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:translate-y-0 group-hover:scale-100 group-hover:opacity-100">
          {t.access === "blocked" ? <Lock className="size-4" /> : isPlaying(t) ? <Pause className="size-5 fill-current" /> : <Play className="size-5 translate-x-[1px] fill-current" />}
        </span>
        {isCurrent(t) && <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-1"><EqBars /></span>}
      </button>
      <div className="mt-3 space-y-0.5">
        <p className={cn("truncate text-sm font-semibold", isCurrent(t) && "text-[#ff7a33]")}>{t.title}</p>
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted"><span aria-hidden className="inline-block size-2 shrink-0 rounded-full bg-[#ff5500]" /><Credit t={t} /></p>
        <p className="text-[11px] text-muted">{[t.genre, t.plays != null ? `${formatCount(t.plays)} plays` : null].filter(Boolean).join(" · ")}</p>
      </div>
    </div>
  );
}

export function SoundCloudCreatorCard({ user }: { user: SoundCloudUserDTO }) {
  return (
    <MediaCard
      href={`/soundcloud/creator/${encodeURIComponent(user.urn)}`}
      cover={user.avatarUrl || `/api/v1/art/artist/${encodeURIComponent(user.urn)}`}
      round
      title={user.username}
      subtitle={[user.followers != null ? `${formatCount(user.followers)} followers` : null, user.city].filter(Boolean).join(" · ") || "SoundCloud creator"}
    />
  );
}

export function SoundCloudPlaylistCard({ playlist }: { playlist: SoundCloudPlaylistDTO }) {
  return (
    <MediaCard
      href={`/soundcloud/playlist/${encodeURIComponent(playlist.urn)}`}
      cover={playlist.artworkUrl || `/api/v1/art/playlist/${encodeURIComponent(playlist.urn)}`}
      title={playlist.title}
      subtitle={<>{playlist.kind === "album" ? "Album" : "Playlist"} · {playlist.owner.username}</>}
    />
  );
}

/**
 * Shown where SoundCloud results would be when the server has no API credentials: what still
 * works (links, SoundCloud's own search) and, for admins, exactly what to configure.
 */
export function SoundCloudSetup({ query, compact }: { query?: string; compact?: boolean }) {
  const { me } = useMe();
  const admin = !!me?.permissions.includes("admin:access");
  return (
    <div className={cn("hairline space-y-3 rounded-2xl bg-gradient-to-br from-[#ff5500]/[0.12] via-card to-card", compact ? "p-4" : "p-5 sm:p-6")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold">SoundCloud search isn&apos;t set up on this server</p>
          <p className="max-w-2xl text-sm text-muted">
            Searching SoundCloud from OpenFy needs credentials for SoundCloud&apos;s official API. Until then you can search on SoundCloud itself
            and paste a track&apos;s link into OpenFy: it plays here in SoundCloud&apos;s official player.
          </p>
        </div>
        <SoundCloudLogoLink />
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={soundCloudSearchUrl(query ?? "")} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-2 rounded-full bg-[#ff5500] px-4 text-sm font-semibold text-white transition hover:brightness-110">
          <Search className="size-4" />{query?.trim() ? `Search “${query.trim().slice(0, 40)}” on SoundCloud` : "Search on SoundCloud"}<ExternalLink className="size-3.5 opacity-80" />
        </a>
        <Link href="/sources" className="inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 ring-white/15 transition hover:bg-white/5"><Link2 className="size-4" />Paste a SoundCloud link</Link>
      </div>
      {admin && !compact && (
        <details className="rounded-xl bg-black/20 p-3 text-sm text-muted">
          <summary className="flex cursor-pointer items-center gap-2 font-semibold text-fg"><Settings2 className="size-4" />Set up SoundCloud search (admins)</summary>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5">
            <li>Register an app at <a className="text-fg underline" href="https://soundcloud.com/you/apps" target="_blank" rel="noopener noreferrer">soundcloud.com/you/apps</a> — SoundCloud requires an Artist Pro subscription to register API apps.</li>
            <li>Set its redirect URI to <code className="rounded bg-white/10 px-1">{typeof window === "undefined" ? "" : `${location.origin}/api/v1/soundcloud/callback`}</code> (or set <code className="rounded bg-white/10 px-1">SOUNDCLOUD_REDIRECT_URI</code>).</li>
            <li>Set <code className="rounded bg-white/10 px-1">SOUNDCLOUD_CLIENT_ID</code> and <code className="rounded bg-white/10 px-1">SOUNDCLOUD_CLIENT_SECRET</code> as server secrets (never in client code), then restart.</li>
          </ol>
          <p className="mt-2">Details and the rules OpenFy follows (no mixing with other sources, session-only caching, attribution) are in docs/ENVIRONMENT.md and docs/PROVIDERS.md.</p>
        </details>
      )}
    </div>
  );
}

/** SoundCloud's mark for headers of screens with SoundCloud data. */
export function SoundCloudLogoLink() {
  return <PoweredBySoundCloud />;
}

/** Section header row with the attribution logo. */
export function SoundCloudHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-2">{action}<PoweredBySoundCloud /></div>
    </div>
  );
}
