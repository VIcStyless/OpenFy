"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// YouTube / YouTube Music / SoundCloud: paste a link (or search YouTube when the server has an
// API key), play it through the provider's official embedded player, and save it to your library.

import { PROVIDER_LABEL, type ExternalItemDTO } from "@openfy/shared";
import { AnimatePresence, motion } from "framer-motion";
import { Bookmark, BookmarkCheck, ExternalLink, Info, Link2, ListEnd, Pause, Play, Search, Shuffle, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ProviderDot } from "@/components/embed-dock";
import { EqBars } from "@/components/music";
import { Button, Cover, Empty, IconButton, Input, PageHeader, Section, Skeleton, cn } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { fromExternal, usePlayer } from "@/lib/player";
import { useMe, useRequireAuth } from "@/lib/session";
import { toast } from "@/lib/toast";

const keyOf = (i: ExternalItemDTO) => `${i.provider}:${i.externalId}`;

function ItemRow({ item, list, index, saved, onSave, onRemove }: {
  item: ExternalItemDTO; list: ExternalItemDTO[]; index: number; saved: boolean; onSave?: () => void; onRemove?: () => void;
}) {
  const current = usePlayer((s) => s.queue[s.index]);
  const status = usePlayer((s) => s.status);
  const playTracks = usePlayer((s) => s.playTracks);
  const addToQueue = usePlayer((s) => s.addToQueue);
  const toggle = usePlayer((s) => s.toggle);
  const isCurrent = current?.id === keyOf(item);
  const playing = isCurrent && status === "playing";
  const play = () => (isCurrent ? toggle() : playTracks(list.map(fromExternal), index, { type: "external", label: "YouTube & SoundCloud", href: "/sources" }));

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -16, transition: { duration: 0.18 } }}
      transition={{ type: "spring", bounce: 0.2, duration: 0.45, delay: Math.min(index, 12) * 0.03 }}
      className={cn("group flex items-center gap-3 rounded-xl p-2 transition hover:bg-white/[0.05]", isCurrent && "bg-white/[0.04]")}
    >
      <button onClick={play} aria-label={playing ? `Pause ${item.title}` : `Play ${item.title}`} className="relative shrink-0">
        <Cover src={item.thumbnailUrl || `/api/v1/art/album/${encodeURIComponent(item.externalId)}`} alt="" className={cn("h-12 shrink-0", item.provider === "youtube" ? "aspect-video" : "aspect-square")} rounded="rounded-lg" />
        <span className={cn("absolute inset-0 grid place-items-center rounded-lg bg-black/50 transition", playing ? "opacity-100" : "opacity-0 group-hover:opacity-100")}>
          {playing ? <><EqBars className="group-hover:hidden" /><Pause className="hidden size-4 fill-current group-hover:block" /></> : <Play className="size-4 fill-current" />}
        </span>
      </button>
      <div className="min-w-0 flex-1">
        <button onClick={play} className={cn("block max-w-full truncate text-left text-sm font-medium", isCurrent ? "text-accent" : "text-fg")}>{item.title}</button>
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
          <ProviderDot provider={item.provider} />
          <span className="truncate">{item.author}</span>
          <span className="hidden sm:inline">· {PROVIDER_LABEL[item.provider]}</span>
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <IconButton label="Add to queue" size="sm" onClick={() => { addToQueue([fromExternal(item)]); toast.info("Added to queue"); }}><ListEnd className="size-4" /></IconButton>
        {onSave && (
          <IconButton label={saved ? "Saved to your library" : "Save to your library"} size="sm" className={cn(saved && "!text-accent")} onClick={onSave} disabled={saved}>
            {saved ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
          </IconButton>
        )}
        <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`Open on ${PROVIDER_LABEL[item.provider]}`} title={`Open on ${PROVIDER_LABEL[item.provider]}`} className="hidden size-8 place-items-center rounded-full text-muted transition hover:bg-white/5 hover:text-fg sm:grid">
          <ExternalLink className="size-4" />
        </a>
        {onRemove && <IconButton label={`Remove ${item.title}`} size="sm" onClick={onRemove}><Trash2 className="size-4" /></IconButton>}
      </div>
    </motion.div>
  );
}

export default function SourcesPage() {
  const { me } = useMe();
  const guard = useRequireAuth();
  const { data: config } = useApi<{ youtubeSearch: boolean }>("external");
  const saved = useApi<{ items: ExternalItemDTO[] }>(me ? "me/external" : null);
  const [url, setUrl] = useState("");
  const [resolving, setResolving] = useState(false);
  const [recent, setRecent] = useState<ExternalItemDTO[]>([]);
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<ExternalItemDTO[] | null>(null);
  const playTracks = usePlayer((s) => s.playTracks);

  const savedItems = saved.data?.items ?? [];
  const savedKeys = new Set(savedItems.map(keyOf));

  const resolve = async (value: string) => {
    if (!value.trim()) return;
    setResolving(true);
    try {
      const { item } = await api<{ item: ExternalItemDTO }>("external/resolve", { body: { url: value } });
      setRecent((r) => [item, ...r.filter((x) => keyOf(x) !== keyOf(item))].slice(0, 20));
      // Only clear the field if it still holds this link (the user may have pasted another meanwhile).
      setUrl((cur) => (cur.trim() === value.trim() ? "" : cur));
    } catch (e) {
      toast.error(e);
    } finally {
      setResolving(false);
    }
  };

  const save = (item: ExternalItemDTO) =>
    guard(async () => {
      try {
        await api("me/external", { body: { url: item.url } });
        await saved.mutate();
        toast.success(`Saved "${item.title}"`);
      } catch (e) {
        toast.error(e);
      }
    }, "Sign in to save tracks")();

  const remove = async (item: ExternalItemDTO) => {
    if (!item.id) return;
    await saved.mutate((d) => d && { items: d.items.filter((x) => x.id !== item.id) }, { revalidate: false });
    try {
      await api(`me/external/${item.id}`, { method: "DELETE" });
    } catch (e) {
      toast.error(e);
      void saved.mutate();
    }
  };

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setSearching(true);
    try {
      setResults((await api<{ items: ExternalItemDTO[] }>(`external/search?q=${encodeURIComponent(q.trim())}`)).items);
    } catch (err) {
      toast.error(err);
    } finally {
      setSearching(false);
    }
  };

  const playAll = (shuffle: boolean) => {
    const items = savedItems.map(fromExternal);
    if (shuffle) items.sort(() => Math.random() - 0.5);
    playTracks(items, 0, { type: "external", label: "YouTube & SoundCloud", href: "/sources" });
  };

  return (
    <div className="space-y-8 pt-2">
      <PageHeader eyebrow="Web sources" title="YouTube & SoundCloud">
        Play tracks from YouTube, YouTube Music, SoundCloud and Audius next to the OpenFy catalog, in one queue. Looking for something to play? Browse the <Link href="/world" className="text-accent hover:underline">world catalog</Link>.
      </PageHeader>

      <form onSubmit={(e) => { e.preventDefault(); void resolve(url); }} className="glass hairline flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <Input
            label="Paste a link"
            name="external-url"
            placeholder="https://music.youtube.com/watch?v=…  or  https://soundcloud.com/artist/track"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onPaste={(e) => { const text = e.clipboardData.getData("text"); if (/^https?:\/\//.test(text.trim())) { e.preventDefault(); setUrl(text); void resolve(text); } }}
            autoComplete="off"
            inputMode="url"
          />
        </div>
        <Button type="submit" variant="primary" loading={resolving} icon={<Link2 className="size-4" />} disabled={!url.trim()}>Add</Button>
      </form>

      {config?.youtubeSearch && (
        me ? (
          <form onSubmit={search} className="flex gap-2">
            <div className="min-w-0 flex-1"><Input name="yt-search" aria-label="Search YouTube" placeholder="Search YouTube…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <Button type="submit" loading={searching} icon={<Search className="size-4" />}>Search</Button>
          </form>
        ) : (
          <p className="text-sm text-muted">Sign in to search YouTube from here — or paste any link above.</p>
        )
      )}

      {results && (
        <Section title="YouTube results" action={<Button size="sm" variant="ghost" onClick={() => setResults(null)}>Clear</Button>}>
          {results.length ? (
            <div className="space-y-0.5"><AnimatePresence initial={false}>{results.map((it, i) => <ItemRow key={keyOf(it)} item={it} list={results} index={i} saved={savedKeys.has(keyOf(it))} onSave={() => void save(it)} />)}</AnimatePresence></div>
          ) : <p className="text-sm text-muted">No embeddable videos found for &ldquo;{q}&rdquo;.</p>}
        </Section>
      )}

      {recent.length > 0 && (
        <Section title="Just added" subtitle="Not saved yet — save the ones you want to keep.">
          <div className="space-y-0.5"><AnimatePresence initial={false}>{recent.map((it, i) => <ItemRow key={keyOf(it)} item={it} list={recent} index={i} saved={savedKeys.has(keyOf(it))} onSave={() => void save(it)} />)}</AnimatePresence></div>
        </Section>
      )}

      <Section
        title="Saved"
        action={savedItems.length > 0 ? (
          <div className="flex gap-2">
            <Button size="sm" variant="primary" icon={<Play className="size-3.5 fill-current" />} onClick={() => playAll(false)}>Play all</Button>
            <Button size="sm" icon={<Shuffle className="size-3.5" />} onClick={() => playAll(true)}>Shuffle</Button>
          </div>
        ) : undefined}
      >
        {!me ? (
          <Empty icon={<Bookmark className="size-6" />} title="Keep your finds" action={<Button size="sm" onClick={guard(() => undefined, "Sign in to save tracks")}>Sign in</Button>}>
            You can play links without an account. Sign in to save them to your library.
          </Empty>
        ) : saved.isLoading ? (
          <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : savedItems.length ? (
          <div className="space-y-0.5"><AnimatePresence initial={false}>{savedItems.map((it, i) => <ItemRow key={it.id ?? keyOf(it)} item={it} list={savedItems} index={i} saved onRemove={() => void remove(it)} />)}</AnimatePresence></div>
        ) : (
          <Empty icon={<Link2 className="size-6" />} title="Nothing saved yet">Paste a YouTube or SoundCloud link above, then save it with the bookmark button.</Empty>
        )}
      </Section>

      <aside className="flex gap-3 rounded-2xl bg-white/[0.04] p-4 text-sm text-muted">
        <Info className="mt-0.5 size-4 shrink-0 text-accent" />
        <div className="space-y-1.5">
          <p className="font-medium text-fg">How this works</p>
          <p>
            Tracks play in YouTube&apos;s and SoundCloud&apos;s own embedded players, shown in the corner while they play. OpenFy never downloads, records or proxies their audio and doesn&apos;t remove their ads — it only stores the title, artist, thumbnail and link of what you save.
          </p>
          <p>
            Audius tracks you save from the world catalog show up here too. Audius allows apps to stream its music, so those play through OpenFy&apos;s own player with the equalizer and visualizer.
          </p>
          <p>
            Because the audio stays inside the provider&apos;s player, OpenFy&apos;s equalizer, crossfade, speed control and visualizer don&apos;t apply to these tracks, plays don&apos;t count toward your stats, and they can&apos;t be added to OpenFy playlists yet. Videos whose owners turned off embedding can&apos;t be played here.
          </p>
        </div>
      </aside>
    </div>
  );
}
