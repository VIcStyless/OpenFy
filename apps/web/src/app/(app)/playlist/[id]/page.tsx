"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import { describeRule, formatMinutes, normalizeSearch, type PlaylistDTO, type SmartPlaylistRules, type TrackDTO, type WorldTrackDTO } from "@openfy/shared";
import { Copy, Download, Flag, Globe, Heart, History, ImagePlus, Lock, Pencil, Pin, PinOff, Plus, RotateCcw, Search, Shuffle, Sparkles, Trash2, Users, Wand2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, use, useEffect, useState } from "react";
import { Menu, PlayFab, TrackList, type Row } from "@/components/music";
import { ExportDialog, HistoryDialog } from "@/components/playlist-tools";
import { SmartRulesEditor } from "@/components/smart-rules";
import { Badge, Button, Cover, Dialog, Empty, ErrorState, IconButton, Input, Skeleton, Switch, Textarea, cn } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { fromDTO, fromWorld, usePlayer } from "@/lib/player";
import { useMe, useRequireAuth } from "@/lib/session";
import { useSources } from "@/lib/sources";
import { useDialogs } from "@/lib/stores";
import { toast } from "@/lib/toast";

function AddSongs({ playlistId, onAdded, existing }: { playlistId: string; onAdded: () => void; existing: Set<string> }) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [settled, setSettled] = useState("");
  const src = useSources();
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  // YouTube allows ~100 searches a day for the whole server: ask it only once typing stops.
  useEffect(() => { const t = setTimeout(() => setSettled(q.trim()), 1200); return () => clearTimeout(t); }, [q]);
  const { data } = useApi<{ tracks: TrackDTO[] }>(debounced ? `search?type=tracks&q=${encodeURIComponent(debounced)}` : null);
  const world = useApi<{ tracks: WorldTrackDTO[]; youtube: WorldTrackDTO[] | null }>(src.ready && settled.length >= 3 && settled === q.trim() ? `world/search?q=${encodeURIComponent(settled)}&${src.param}` : null);
  const add = async (id: string, title: string) => {
    try { await api(`playlists/${playlistId}/tracks`, { body: { trackIds: [id] } }); toast.success(`Added “${title}”`); onAdded(); } catch (e) { toast.error(e); }
  };
  const worldItems = [...(world.data?.youtube ?? []), ...(world.data?.tracks ?? [])].slice(0, 10);
  return (
    <div className="hairline space-y-3 rounded-2xl bg-card p-4">
      <p className="text-sm font-semibold">Let&apos;s find something for your playlist</p>
      <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for songs or artists" aria-label="Search songs to add" className="h-10 w-full rounded-xl bg-white/[0.06] pl-9 pr-3 text-sm outline-none ring-1 ring-line focus:ring-accent" /></div>
      <div className="space-y-1">
        {data?.tracks.slice(0, 6).map((t) => (
          <div key={t.id} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-white/[0.04]">
            <Cover src={t.coverUrl} alt="" className="size-10" rounded="rounded-md" />
            <div className="min-w-0 flex-1"><p className="truncate text-sm">{t.title}</p><p className="truncate text-xs text-muted">{t.artist.name} · OpenFy</p></div>
            <Button size="sm" variant="outline" onClick={() => void add(t.id, t.title)}>{existing.has(t.id) ? "Add again" : "Add"}</Button>
          </div>
        ))}
        {worldItems.map((t) => (
          <div key={`${t.provider}:${t.id}`} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-white/[0.04]">
            <Cover src={t.artworkUrl} alt="" className="size-10" rounded="rounded-md" />
            <div className="min-w-0 flex-1"><p className="truncate text-sm">{t.title}</p><p className="truncate text-xs text-muted">{t.artist} · {t.provider === "youtube" ? "YouTube Music" : "Audius"}</p></div>
            <Button size="sm" variant="outline" onClick={() => void add(`${t.provider}:${t.id}`, t.title)}>{existing.has(`${t.provider}:${t.id}`) ? "Add again" : "Add"}</Button>
          </div>
        ))}
        {q.trim() !== settled && q.trim().length >= 3 && <p className="px-1.5 text-xs text-muted">Searching YouTube Music when you stop typing…</p>}
      </div>
    </div>
  );
}

/** Songs that fit the playlist: the station of one of its songs (YouTube, OpenFy or Audius). */
function Recommended({ tracks, canAdd, onAdd }: { tracks: Row[]; canAdd: boolean; onAdd: (id: string, title: string) => void }) {
  const yt = tracks.find((t) => t.kind === "world" && t.provider === "youtube") as (WorldTrackDTO & { kind: "world" }) | undefined;
  const au = tracks.find((t) => t.kind === "world" && t.provider === "audius") as (WorldTrackDTO & { kind: "world" }) | undefined;
  const cat = tracks.find((t) => t.kind !== "world") as TrackDTO | undefined;
  const have = new Set(tracks.map((t) => (t.kind === "world" ? `${t.provider}:${t.id}` : t.id)));
  const region = (() => { try { return new Intl.Locale(navigator.language).maximize().region ?? "US"; } catch { return "US"; } })();
  const path = yt ? `world/radio?type=ytsong&id=${encodeURIComponent(yt.id)}&round=0&exclude=${encodeURIComponent(yt.id)}&region=${region}`
    : cat ? `recommendations/radio?type=track&id=${encodeURIComponent(cat.id)}&round=0&exclude=${encodeURIComponent(cat.id)}`
    : au ? `world/radio?type=track&id=${encodeURIComponent(au.id)}&round=0&exclude=${encodeURIComponent(au.id)}` : null;
  const { data } = useApi<{ items: (TrackDTO | WorldTrackDTO)[] }>(path);
  const seed = yt ?? cat ?? au;
  const s = usePlayer();
  if (!path || !seed) return null;
  const items = (data?.items ?? []).filter((t) => !have.has("provider" in t ? `${t.provider}:${t.id}` : t.id)).slice(0, 10);
  if (!items.length) return null;
  return (
    <section className="space-y-3">
      <div><p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted"><Sparkles className="size-3.5" />Recommended</p><h2 className="text-xl font-bold tracking-tight">Songs that fit this playlist</h2><p className="text-xs text-muted">Based on “{seed.title}”</p></div>
      <div className="space-y-1">
        {items.map((t, i) => {
          const world = "provider" in t;
          const id = world ? `${t.provider}:${t.id}` : t.id;
          const cover = world ? t.artworkUrl : t.coverUrl;
          const artist = world ? t.artist : t.artist.name;
          return (
            <div key={id} className="group flex items-center gap-3 rounded-xl p-1.5 hover:bg-white/[0.04]">
              <button onClick={() => s.playTracks(items.map((x) => ("provider" in x ? fromWorld(x) : fromDTO(x))), i, { type: "related", label: `Recommended for this playlist` })} aria-label={`Play ${t.title}`} className="shrink-0"><Cover src={cover} alt="" className="size-10" rounded="rounded-md" /></button>
              <div className="min-w-0 flex-1"><p className="truncate text-sm">{t.title}</p><p className="truncate text-xs text-muted">{artist}{world ? ` · ${t.provider === "youtube" ? "YouTube Music" : "Audius"}` : " · OpenFy"}</p></div>
              {canAdd && <IconButton label={`Add ${t.title} to this playlist`} size="sm" onClick={() => onAdd(id, t.title)}><Plus className="size-4" /></IconButton>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function PlaylistInner({ id }: { id: string }) {
  const { me } = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const { data, error, mutate } = useApi<{ playlist: PlaylistDTO }>(`playlists/${id}`);
  const s = usePlayer();
  const guard = useRequireAuth();
  const open = useDialogs((d) => d.open);
  const [editing, setEditing] = useState(params.get("edit") === "1");
  const [rulesOpen, setRulesOpen] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", isPublic: true, isCollaborative: false, folder: "" });
  const [exporting, setExporting] = useState(false);
  const [history, setHistory] = useState(false);
  const { data: mine, mutate: mutateMine } = useApi<{ items: PlaylistDTO[] }>(me ? "playlists" : null);
  const folders = [...new Set((mine?.items ?? []).map((x) => x.folder).filter((f): f is string => !!f))].sort();
  const [rules, setRules] = useState<SmartPlaylistRules | null>(null);
  const [filter, setFilter] = useState("");
  const [coverBusy, setCoverBusy] = useState(false);
  const { mutate: mutateMe } = useMe();
  useEffect(() => { if (data) { setForm({ title: data.playlist.title, description: data.playlist.description, isPublic: data.playlist.isPublic, isCollaborative: data.playlist.isCollaborative, folder: data.playlist.folder ?? "" }); setRules(data.playlist.smartRules ?? null); } }, [data]);

  if (error) return <div className="pt-6"><ErrorState error={error} /></div>;
  if (!data) return <div className="space-y-6 pt-6"><Skeleton className="h-60" /><Skeleton className="h-96" /></div>;
  const p = data.playlist;
  // Every entry in order: OpenFy catalog and world catalog.
  const allTracks: Row[] = p.items
    ? p.items.map((i) => (i.kind === "world" ? { ...i.track, kind: "world" as const, entryId: i.entryId } : { ...i.track, entryId: i.entryId }))
    : (p.tracks ?? []);
  // Filtering shows matching songs only (reordering is off while a filter is on).
  const words = normalizeSearch(filter).split(" ").filter(Boolean);
  const tracks: Row[] = words.length
    ? allTracks.filter((t) => { const hay = normalizeSearch(`${t.title} ${t.kind === "world" ? t.artist : t.artist.name}`); return words.every((w) => hay.includes(w)); })
    : allTracks;
  const pinned = !!me?.settings.pinnedPlaylists?.includes(p.id);
  const toPlayer = (r: Row) => (r.kind === "world" ? fromWorld(r) : fromDTO(r));
  const playAll = (start: number) => s.playTracks(allTracks.map(toPlayer), start, ctx);
  const isOwner = me?.id === p.owner.id;
  const canEditTracks = !!me && p.canEdit && !p.isSmart;
  const ctx = { type: "playlist", id: p.id, label: p.title, href: `/playlist/${p.id}` };
  const playingThis = s.context?.type === "playlist" && s.context.id === p.id;

  const saveMeta = async () => {
    try { await api(`playlists/${p.id}`, { method: "PATCH", body: { ...form, folder: form.folder.trim() || null } }); await mutate(); await mutateMine(); setEditing(false); toast.success("Playlist updated"); } catch (e) { toast.error(e); }
  };
  const saveRules = async () => {
    try { await api(`playlists/${p.id}`, { method: "PATCH", body: { smartRules: rules } }); await mutate(); setRulesOpen(false); toast.success("Rules updated"); } catch (e) { toast.error(e); }
  };
  const remove = async (row: Row) => {
    try { await api(`playlists/${p.id}/tracks?entryId=${row.entryId}`, { method: "DELETE" }); await mutate(); toast.info(`Removed “${row.title}”`); } catch (e) { toast.error(e); }
  };
  const move = async (row: Row, toIndex: number) => {
    const optimistic = [...(p.items ?? [])];
    const from = optimistic.findIndex((t) => t.entryId === row.entryId);
    const [m] = optimistic.splice(from, 1);
    optimistic.splice(toIndex, 0, m!);
    await mutate({ playlist: { ...p, items: optimistic } }, { revalidate: false });
    try { await api(`playlists/${p.id}/tracks`, { method: "PATCH", body: { entryId: row.entryId, toIndex } }); } catch (e) { toast.error(e); }
    await mutate();
  };
  const del = async () => {
    if (!confirm(`Delete “${p.title}”? This can't be undone.`)) return;
    try { await api(`playlists/${p.id}`, { method: "DELETE" }); toast.success("Playlist deleted"); router.push("/playlists"); } catch (e) { toast.error(e); }
  };
  const toggleSave = guard(async () => {
    try { await api(`playlists/${p.id}/save`, { method: p.saved ? "DELETE" : "PUT" }); await mutate(); toast.success(p.saved ? "Removed from library" : "Saved to library"); } catch (e) { toast.error(e); }
  }, "Sign in to save playlists");
  const togglePin = guard(async () => {
    const list = me?.settings.pinnedPlaylists ?? [];
    const next = pinned ? list.filter((x) => x !== p.id) : [p.id, ...list].slice(0, 30);
    try { await api("me/settings", { method: "PATCH", body: { pinnedPlaylists: next } }); await mutateMe(); toast.success(pinned ? "Unpinned" : "Pinned to the top of your library"); } catch (e) { toast.error(e); }
  }, "Sign in to pin playlists");
  const uploadCover = async (file: File | undefined) => {
    if (!file) return;
    setCoverBusy(true);
    try { const form = new FormData(); form.append("file", file); await api(`playlists/${p.id}/cover`, { form }); await mutate(); await mutateMine(); toast.success("Cover updated"); } catch (e) { toast.error(e); } finally { setCoverBusy(false); }
  };
  const resetCover = async () => {
    setCoverBusy(true);
    try { await api(`playlists/${p.id}/cover`, { method: "DELETE" }); await mutate(); await mutateMine(); toast.success("Back to the generated cover"); } catch (e) { toast.error(e); } finally { setCoverBusy(false); }
  };
  const addToThis = async (id: string, title: string) => {
    try { await api(`playlists/${p.id}/tracks`, { body: { trackIds: [id] } }); await mutate(); toast.success(`Added “${title}”`); } catch (e) { toast.error(e); }
  };
  const copyLink = async () => { await navigator.clipboard.writeText(`${location.origin}/playlist/${p.id}`); toast.success("Link copied"); };
  const duplicate = guard(async () => {
    try { const r = await api<{ playlist: PlaylistDTO }>("playlists", { body: { title: `${p.title} (copy)`, description: p.description, copyFrom: p.id } }); router.push(`/playlist/${r.playlist.id}`); toast.success("Copied to your playlists"); } catch (e) { toast.error(e); }
  });

  return (
    <div className="space-y-8">
      <header className="relative isolate -mx-4 -mt-16 flex flex-col gap-6 px-4 pb-6 pt-24 sm:-mx-6 sm:flex-row sm:items-end sm:px-6">
        <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden opacity-50"><Cover src={p.coverUrl} alt="" className="size-full scale-150 blur-3xl" rounded="" /></div>
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-transparent to-surface" />
        <Cover src={p.coverUrl} alt={p.title} className="mx-auto size-56 shrink-0 shadow-2xl shadow-black/60 sm:mx-0" rounded="rounded-2xl" priority />
        <div className="min-w-0 space-y-3">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-white/70">
            {p.isSmart ? <><Wand2 className="size-3.5" />Smart playlist</> : "Playlist"}
            {p.isPublic ? <Globe className="size-3.5" aria-label="Public" /> : <Lock className="size-3.5" aria-label="Private" />}
            {p.isCollaborative && <Badge tone="accent"><Users className="size-3" />Collaborative</Badge>}
          </p>
          <h1 className="break-words text-4xl font-black tracking-tight sm:text-6xl">{p.title}</h1>
          {p.description && <p className="max-w-2xl text-sm text-muted">{p.description}</p>}
          <p className="text-sm text-white/80"><Link href={`/u/${p.owner.username}`} className="font-semibold text-fg hover:underline">{p.owner.displayName}</Link> · {p.trackCount} songs, {formatMinutes(p.durationMs)}</p>
          {p.isSmart && p.smartRules && <p className="flex flex-wrap gap-1.5">{p.smartRules.rules.map((r, i) => <Badge key={i}>{describeRule(r)}</Badge>)}<Badge>match {p.smartRules.match}</Badge></p>}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <PlayFab size="lg" playing={playingThis && s.status === "playing"} onClick={() => (playingThis ? s.toggle() : allTracks.length ? playAll(0) : toast.info("This playlist is empty"))} />
        <IconButton label="Shuffle play" size="lg" onClick={() => { if (!allTracks.length) return; if (!s.shuffle) s.toggleShuffle(); playAll(Math.floor(Math.random() * allTracks.length)); }}><Shuffle className="size-5" /></IconButton>
        {me && <IconButton label={pinned ? "Unpin playlist" : "Pin playlist"} size="lg" active={pinned} onClick={togglePin}>{pinned ? <PinOff className="size-5" /> : <Pin className="size-5" />}</IconButton>}
        {!isOwner && <IconButton label={p.saved ? "Remove from library" : "Save to library"} size="lg" className={cn(p.saved && "!text-accent")} onClick={toggleSave}><Heart className={cn("size-6", p.saved && "fill-current")} /></IconButton>}
        {isOwner && <Button variant="outline" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Edit details</Button>}
        {isOwner && p.isSmart && <Button variant="outline" icon={<Wand2 className="size-4" />} onClick={() => setRulesOpen(true)}>Edit rules</Button>}
        <Menu items={[
          { label: "Copy link", icon: <Copy />, onClick: () => void copyLink() },
          { label: "Duplicate to my playlists", icon: <Copy />, onClick: duplicate, hidden: !tracks.length },
          { label: "Export…", icon: <Download />, onClick: () => setExporting(true), hidden: !tracks.length },
          { label: "Version history", icon: <History />, onClick: () => setHistory(true), hidden: !canEditTracks },
          { label: "Delete playlist", icon: <Trash2 />, onClick: () => void del(), danger: true, hidden: !isOwner },
          { label: "Report playlist", icon: <Flag />, onClick: guard(() => open({ report: { targetType: "playlist", targetId: p.id, label: p.title } })), hidden: isOwner },
        ]} />
      </div>

      {allTracks.length > 8 && (
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find in this playlist" aria-label="Find in this playlist" className="h-9 w-full rounded-full bg-white/[0.06] pl-9 pr-3 text-sm outline-none ring-1 ring-line focus:ring-accent" />
        </div>
      )}
      {words.length > 0 && !tracks.length ? <Empty title={`No songs in this playlist match “${filter}”`} /> : allTracks.length ? (
        <TrackList tracks={tracks} context={ctx} onRemove={canEditTracks ? (r) => void remove(r) : undefined} onMove={canEditTracks && !words.length ? (r, i) => void move(r, i) : undefined} />
      ) : (
        <Empty title={p.isSmart ? "No tracks match these rules yet" : "This playlist is empty"}>{p.isSmart ? "Try loosening a rule." : canEditTracks ? "Search for songs below to add them." : "Check back later."}</Empty>
      )}
      {canEditTracks && <AddSongs playlistId={p.id} existing={new Set(allTracks.map((t) => (t.kind === "world" ? `${t.provider}:${t.id}` : t.id)))} onAdded={() => void mutate()} />}
      {!p.isSmart && allTracks.length > 0 && <Recommended tracks={allTracks} canAdd={!!canEditTracks} onAdd={(id, title) => void addToThis(id, title)} />}

      <Dialog open={editing} onClose={() => setEditing(false)} title="Edit details">
        <div className="mb-4 flex items-center gap-4">
          <Cover src={p.coverUrl} alt="" className="size-24 shrink-0 shadow-lg" rounded="rounded-xl" />
          <div className="space-y-2">
            <label className={cn("inline-flex h-9 cursor-pointer items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-semibold transition hover:bg-white/15", coverBusy && "pointer-events-none opacity-60")}>
              <ImagePlus className="size-4" />{coverBusy ? "Uploading…" : "Upload a cover"}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Upload a cover image" onChange={(e) => { void uploadCover(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {p.coverUrl.startsWith("/api/v1/media/") && <button type="button" onClick={() => void resetCover()} className="flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-fg"><RotateCcw className="size-3.5" />Use the generated cover</button>}
            <p className="text-xs text-muted">PNG, JPEG or WebP, up to 4 MB.</p>
          </div>
        </div>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void saveMeta(); }}>
          <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required maxLength={100} />
          <Textarea label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={500} />
          <div className="flex items-center justify-between text-sm"><span>Public</span><Switch label="Public" checked={form.isPublic} onChange={(v) => setForm({ ...form, isPublic: v })} /></div>
          {!p.isSmart && <div className="flex items-center justify-between text-sm"><span>Collaborative</span><Switch label="Collaborative" checked={form.isCollaborative} onChange={(v) => setForm({ ...form, isCollaborative: v })} /></div>}
          <Input label="Folder" value={form.folder} onChange={(e) => setForm({ ...form, folder: e.target.value })} maxLength={60} placeholder="No folder" list="playlist-folders" />
          <datalist id="playlist-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
          <Button type="submit" variant="primary" className="w-full">Save</Button>
        </form>
      </Dialog>
      <ExportDialog playlistId={p.id} open={exporting} onClose={() => setExporting(false)} />
      {canEditTracks && <HistoryDialog playlistId={p.id} open={history} onClose={() => setHistory(false)} canRestore={isOwner} onRestored={() => void mutate()} />}
      <Dialog open={rulesOpen} onClose={() => setRulesOpen(false)} title="Smart playlist rules" wide>
        {rules && <SmartRulesEditor value={rules} onChange={setRules} />}
        <Button variant="primary" className="mt-5 w-full" onClick={() => void saveRules()}>Save rules</Button>
      </Dialog>
    </div>
  );
}

export default function PlaylistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense><PlaylistInner id={id} /></Suspense>;
}
