"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// SoundCloud in OpenFy: search (tracks, creators, playlists), underground scenes, the listener's
// connected account, and saved SoundCloud songs. Everything comes from SoundCloud's official API;
// songs play in SoundCloud's own player, in SoundCloud-only sessions.
import { SOUNDCLOUD_SCENES, sortSoundCloud, type ExternalItemDTO, type SoundCloudPlaylistDTO, type SoundCloudSort, type SoundCloudTrackDTO, type SoundCloudUserDTO } from "@openfy/shared";
import { Loader2, LogOut, Search, ShieldCheck, Unplug } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { MediaCard } from "@/components/music";
import { PoweredBySoundCloud, SoundCloudCreatorCard, SoundCloudHeader, SoundCloudPlaylistCard, SoundCloudSetup, SoundCloudTrackList } from "@/components/soundcloud";
import { Button, Empty, ErrorState, Shelf, Skeleton, Tabs, cn } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { fromExternal, usePlayer } from "@/lib/player";
import { useProviders } from "@/lib/providers";
import { useMe } from "@/lib/session";
import { toast } from "@/lib/toast";

type Kind = "tracks" | "users" | "playlists";

function useSettled<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

function SearchResults({ q }: { q: string }) {
  const [kind, setKind] = useState<Kind>("tracks");
  const [sort, setSort] = useState<SoundCloudSort>("relevance");
  const [pages, setPages] = useState<SoundCloudTrackDTO[][]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const tracks = useApi<{ tracks: SoundCloudTrackDTO[]; cursor: string | null }>(kind === "tracks" ? `soundcloud/search?type=tracks&q=${encodeURIComponent(q)}` : null);
  const users = useApi<{ users: SoundCloudUserDTO[] }>(kind === "users" ? `soundcloud/search?type=users&q=${encodeURIComponent(q)}` : null);
  const lists = useApi<{ playlists: SoundCloudPlaylistDTO[] }>(kind === "playlists" ? `soundcloud/search?type=playlists&q=${encodeURIComponent(q)}` : null);
  useEffect(() => { setPages([]); setCursor(null); }, [q, kind]);
  useEffect(() => { if (tracks.data) setCursor(tracks.data.cursor); }, [tracks.data]);
  const all = [...(tracks.data?.tracks ?? []), ...pages.flat()];
  const shown = sortSoundCloud(all, sort);
  const loadMore = async () => {
    if (!cursor) return;
    setMore(true);
    try {
      const r = await api<{ tracks: SoundCloudTrackDTO[]; cursor: string | null }>(`soundcloud/search?type=tracks&cursor=${encodeURIComponent(cursor)}`);
      setPages((p) => [...p, r.tracks]);
      setCursor(r.cursor);
    } catch (e) { toast.error(e); } finally { setMore(false); }
  };
  const error = tracks.error ?? users.error ?? lists.error;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs<Kind> value={kind} onChange={setKind} tabs={[{ id: "tracks", label: "Tracks" }, { id: "users", label: "Creators" }, { id: "playlists", label: "Playlists" }]} />
        {kind === "tracks" && (
          <label className="flex items-center gap-2 text-xs text-muted">Sort
            <select value={sort} onChange={(e) => setSort(e.target.value as SoundCloudSort)} className="h-9 rounded-full bg-white/[0.06] px-3 text-sm text-fg outline-none ring-1 ring-line focus:ring-[#ff5500] [&>option]:bg-surface" aria-label="Sort SoundCloud results">
              <option value="relevance">Best match</option>
              <option value="plays">Most played</option>
              <option value="likes">Most liked</option>
              <option value="newest">Newest</option>
              <option value="shortest">Shortest</option>
              <option value="longest">Longest (mixes, DJ sets)</option>
            </select>
          </label>
        )}
      </div>
      {error && <ErrorState error={error} />}
      {kind === "tracks" && (
        <>
          {!tracks.data && !tracks.error && <Skeleton className="h-72" />}
          {tracks.data && !all.length && <Empty icon={<Search className="size-5" />} title={`Nothing on SoundCloud for “${q}”`}>Try an artist, a genre like “phonk”, or words like “remix” or “dj set”.</Empty>}
          {!!shown.length && <SoundCloudTrackList tracks={shown} context={{ type: "soundcloud-search", id: q, label: `“${q}” on SoundCloud`, href: `/soundcloud?q=${encodeURIComponent(q)}` }} />}
          {sort !== "relevance" && !!shown.length && <p className="text-xs text-muted">Sorted within the {all.length} results loaded so far (SoundCloud ranks searches by relevance).</p>}
          {cursor && <div className="flex justify-center"><Button variant="secondary" onClick={() => void loadMore()} loading={more}>Load more</Button></div>}
        </>
      )}
      {kind === "users" && (
        users.data ? (users.data.users.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{users.data.users.map((u) => <SoundCloudCreatorCard key={u.urn} user={u} />)}</div> : <Empty title={`No creators named “${q}”`} />)
          : !users.error && <Skeleton className="h-56" />
      )}
      {kind === "playlists" && (
        lists.data ? (lists.data.playlists.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{lists.data.playlists.map((p) => <SoundCloudPlaylistCard key={p.urn} playlist={p} />)}</div> : <Empty title={`No playlists for “${q}”`} />)
          : !lists.error && <Skeleton className="h-56" />
      )}
    </section>
  );
}

function Scenes() {
  const params = useSearchParams();
  const router = useRouter();
  const scene = params.get("scene") ?? SOUNDCLOUD_SCENES[0]!.slug;
  const { data, error } = useApi<{ name: string; tracks: SoundCloudTrackDTO[] }>(`soundcloud/scene/${scene}`);
  return (
    <section className="space-y-4">
      <SoundCloudHeader title="Underground scenes" subtitle="Popular new uploads from the last 30 days, ranked by plays" />
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Scenes">
        {SOUNDCLOUD_SCENES.map((s) => (
          <button key={s.slug} role="tab" aria-selected={s.slug === scene} onClick={() => router.replace(`/soundcloud?scene=${s.slug}`, { scroll: false })}
            className={cn("h-9 shrink-0 rounded-full px-4 text-sm font-semibold transition", s.slug === scene ? "bg-[#ff5500] text-white" : "bg-white/[0.06] text-fg/80 hover:bg-[#ff5500]/20")}>
            {s.name}
          </button>
        ))}
      </div>
      {error ? <ErrorState error={error} /> : !data ? <Skeleton className="h-72" /> : data.tracks.length
        ? <SoundCloudTrackList tracks={data.tracks} numbered context={{ type: "soundcloud-scene", id: scene, label: `${data.name} on SoundCloud`, href: `/soundcloud?scene=${scene}` }} />
        : <Empty title={`No new ${data.name} uploads found`}>SoundCloud didn&apos;t return recent uploads for this scene. Try another one.</Empty>}
    </section>
  );
}

function YourSoundCloud() {
  const { soundcloud, mutate } = useProviders();
  const { data, error, mutate: reload, isLoading } = useApi<{ connected: boolean; profile?: SoundCloudUserDTO | null; likes?: SoundCloudTrackDTO[]; playlists?: SoundCloudPlaylistDTO[] }>(soundcloud.connected ? "soundcloud/me" : null);
  const [busy, setBusy] = useState(false);
  if (!soundcloud.connect) return null;
  const disconnect = async () => {
    setBusy(true);
    try {
      await api("soundcloud/me", { method: "DELETE" });
      await Promise.all([mutate(), reload()]);
      toast.success("Disconnected. OpenFy deleted your SoundCloud tokens.");
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  if (!soundcloud.connected) {
    return (
      <section className="hairline flex flex-col gap-4 rounded-2xl bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="font-semibold">Connect your SoundCloud account</p>
          <p className="max-w-xl text-sm text-muted">See your SoundCloud likes and playlists here. OpenFy keeps only the access tokens (encrypted), fetches everything else live, and deletes the tokens the moment you disconnect.</p>
        </div>
        <a href="/api/v1/soundcloud/connect" className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-[#ff5500] px-5 text-sm font-semibold text-white transition hover:brightness-110"><ShieldCheck className="size-4" />Connect SoundCloud</a>
      </section>
    );
  }
  return (
    <section className="space-y-6">
      <SoundCloudHeader
        title={data?.profile ? `Your SoundCloud · ${data.profile.username}` : "Your SoundCloud"}
        subtitle="Fetched live from your account; nothing is stored"
        action={<Button size="sm" variant="ghost" icon={<Unplug className="size-4" />} loading={busy} onClick={() => void disconnect()}>Disconnect</Button>}
      />
      {error && <ErrorState error={error} retry={() => reload()} />}
      {isLoading && !data && <Skeleton className="h-48" />}
      {!!data?.likes?.length && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold">Your likes</h3>
          <SoundCloudTrackList tracks={data.likes.slice(0, 50)} context={{ type: "soundcloud-likes", label: "Your SoundCloud likes", href: "/soundcloud" }} />
        </div>
      )}
      {!!data?.playlists?.length && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold">Your playlists</h3>
          <Shelf>{data.playlists.map((p) => <SoundCloudPlaylistCard key={p.urn} playlist={p} />)}</Shelf>
        </div>
      )}
      {data?.connected && !data.likes?.length && !data.playlists?.length && <p className="text-sm text-muted">No likes or playlists on your SoundCloud account yet.</p>}
    </section>
  );
}

/** SoundCloud songs saved to the OpenFy library (these play even without API credentials). */
function SavedSoundCloud() {
  const { me } = useMe();
  const { data } = useApi<{ items: ExternalItemDTO[] }>(me ? "me/external" : null);
  const playTracks = usePlayer((s) => s.playTracks);
  const items = (data?.items ?? []).filter((i) => i.provider === "soundcloud");
  if (!items.length) return null;
  return (
    <section className="space-y-4">
      <SoundCloudHeader title="Saved from SoundCloud" subtitle="In your OpenFy library" />
      <Shelf>
        {items.map((it, i) => (
          <MediaCard key={it.externalId} href="/sources" cover={it.thumbnailUrl || `/api/v1/art/album/${encodeURIComponent(it.externalId)}`} title={it.title} subtitle={it.author}
            onPlay={() => playTracks(items.map(fromExternal), i, { type: "soundcloud-saved", label: "Saved from SoundCloud", href: "/soundcloud" })} />
        ))}
      </Shelf>
    </section>
  );
}

function SoundCloudHub() {
  const params = useSearchParams();
  const router = useRouter();
  const { ready, soundcloud, mutate } = useProviders();
  const { me } = useMe();
  const [text, setText] = useState(params.get("q") ?? "");
  const settled = useSettled(text.trim(), 500);
  useEffect(() => {
    const result = params.get("connect");
    if (!result) return;
    if (result === "ok") { toast.success("SoundCloud connected"); void mutate(); } else toast.error(result);
    router.replace("/soundcloud", { scroll: false });
  }, [params, router, mutate]);
  useEffect(() => {
    const cur = params.get("q") ?? "";
    if (settled !== cur && (settled.length >= 2 || !settled)) router.replace(settled ? `/soundcloud?q=${encodeURIComponent(settled)}` : "/soundcloud", { scroll: false });
  }, [settled, params, router]);
  const q = params.get("q")?.trim() ?? "";

  return (
    <div className="space-y-10 pt-2">
      <header className="relative isolate overflow-hidden rounded-3xl p-6 sm:p-8">
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-br from-[#ff5500]/30 via-[#ff5500]/[0.08] to-transparent" />
        <div aria-hidden className="absolute -right-24 -top-24 -z-10 size-72 rounded-full bg-[#ff5500]/25 blur-3xl" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#ff7a33]">Underground & independent</p>
            <h1 className="text-3xl font-black tracking-tight sm:text-5xl">SoundCloud</h1>
            <p className="max-w-2xl text-sm text-muted">Remixes, DJ sets, bedroom producers and whole scenes that never reach the charts — searched through SoundCloud&apos;s official API and played in SoundCloud&apos;s own player. SoundCloud songs play in a queue of their own, as SoundCloud&apos;s terms require.</p>
          </div>
          <PoweredBySoundCloud />
        </div>
        {soundcloud.search && (
          <form role="search" className="relative mt-6 max-w-2xl" onSubmit={(e) => e.preventDefault()}>
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Tracks, creators, remixes, DJ sets…" aria-label="Search SoundCloud"
              className="h-12 w-full rounded-2xl bg-black/30 pl-11 pr-10 text-base outline-none ring-1 ring-white/10 backdrop-blur transition placeholder:text-muted focus:ring-[#ff5500]" />
            {text !== settled && <Loader2 className="absolute right-4 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted" />}
          </form>
        )}
      </header>

      {!ready ? <Skeleton className="h-40" /> : !soundcloud.search ? (
        <>
          <SoundCloudSetup query={q} />
          <SavedSoundCloud />
        </>
      ) : !me ? (
        <Empty title="Sign in to search SoundCloud" action={<a href="/login?next=/soundcloud" className="inline-flex h-9 items-center gap-2 rounded-full bg-fg px-4 text-sm font-semibold text-bg"><LogOut className="size-4 rotate-180" />Sign in</a>}>
          SoundCloud&apos;s API is shared by everyone on this server, so searching needs an account.
        </Empty>
      ) : (
        <>
          {q ? <SearchResults q={q} /> : <Scenes />}
          <YourSoundCloud />
          <SavedSoundCloud />
        </>
      )}
    </div>
  );
}

export default function SoundCloudPage() {
  return <Suspense><SoundCloudHub /></Suspense>;
}
