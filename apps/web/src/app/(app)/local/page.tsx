"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Local Files: your own music, stored only in this browser (IndexedDB). Never uploaded.
import { formatDuration, formatMinutes, timeAgo } from "@openfy/shared";
import { AlertTriangle, FileAudio, FileText, FolderOpen, PencilLine, HardDrive, ListPlus, Pause, Play, Plus, Search, ShieldCheck, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Menu } from "@/components/music";
import { Badge, Button, Cover, Dialog, Empty, Input, PageHeader, Tabs, cn } from "@/components/ui";
import {
  browserCanPlay, clearLibrary, deletePlaylist, deleteTracks, findLikelyDuplicates, importFiles, listPlaylists, listTracks, savePlaylist,
  type ImportResult, type LocalPlaylist, type LocalTrack,
} from "@/lib/local-db";
import { useWindowedList } from "@/lib/use-window";
import { importLyricsFile, loadImportedLyrics, removeImportedLyrics } from "@/lib/local-lyrics";
import { useMods } from "@/lib/mods";
import { EditedMark } from "@/components/mods";
import { fromLocal, usePlayer } from "@/lib/player";
import { toast } from "@/lib/toast";

type Tab = "tracks" | "recent" | "albums" | "artists" | "playlists" | "duplicates";

const bytes = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Everything OpenFy knows about a local file — read on this device, never uploaded. */
function FileInfo({ t, onClose }: { t: LocalTrack | null; onClose: () => void }) {
  const lrc = t ? loadImportedLyrics(t.id) : null;
  const rows: [string, string][] = t ? [
    ["File", t.fileName],
    ["Format", `${t.mime.replace("audio/", "").toUpperCase()}${t.lossless ? " · lossless" : ""}`],
    ["Size", bytes(t.size)],
    ["Duration", formatDuration(t.durationMs)],
    ["Bitrate", t.bitrate ? `${Math.round(t.bitrate / 1000)} kbps` : "—"],
    ["Sample rate", t.sampleRate ? `${(t.sampleRate / 1000).toFixed(1)} kHz` : "—"],
    ["Title", t.title], ["Artist", t.artist], ["Album", t.album || "—"], ["Album artist", t.albumArtist || "—"],
    ["Year", t.year ? String(t.year) : "—"], ["Genre", t.genre ?? "—"], ["Track", t.trackNo ? String(t.trackNo) : "—"], ["BPM", t.bpm ? String(t.bpm) : "—"],
    ["Cover art", t.hasCover ? "Embedded in the file" : "None (generated)"],
    ["Lyrics", lrc ? "Imported by you" : "From the file's tags, if any"],
    ["Inferred tags", t.missing.length ? `${t.missing.join(", ")} (from the file name)` : "None"],
    ["Added", timeAgo(new Date(t.addedAt).toISOString())],
    ["Fingerprint", t.id],
  ] : [];
  return (
    <Dialog open={!!t} onClose={onClose} title="File info" wide>
      {t && (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <Cover src={t.hasCover ? `local-cover:${t.id}` : `/api/v1/art/album/${encodeURIComponent(t.album)}`} alt="" className="size-20 shrink-0" rounded="rounded-xl" />
            <div className="min-w-0"><p className="truncate text-lg font-bold">{t.title}</p><p className="truncate text-sm text-muted">{t.artist}</p></div>
          </div>
          <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
            {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="break-words">{v}</dd></div>)}
          </dl>
          <p className="text-xs text-muted">Read on this device from the file and its tags. Nothing here was uploaded.</p>
        </div>
      )}
    </Dialog>
  );
}

export default function LocalPage() {
  const [tracks, setTracks] = useState<LocalTrack[] | null>(null);
  const [playlists, setPlaylists] = useState<LocalPlaylist[]>([]);
  const [tab, setTab] = useState<Tab>("tracks");
  const [q, setQ] = useState("");
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [drag, setDrag] = useState(false);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [newPl, setNewPl] = useState<string[] | null>(null);
  const [plName, setPlName] = useState("");
  const [filter, setFilter] = useState<{ kind: "album" | "artist"; value: string } | null>(null);
  const [info, setInfo] = useState<LocalTrack | null>(null);
  const lrcInput = useRef<HTMLInputElement>(null);
  const lrcFor = useRef<LocalTrack | null>(null);
  const pickLyrics = (t: LocalTrack) => { lrcFor.current = t; lrcInput.current?.click(); };
  const onLyricsFile = async (file: File | undefined) => {
    const t = lrcFor.current;
    if (!file || !t) return;
    try { const r = await importLyricsFile(t.id, file); toast.success(r.synced ? `Synced lyrics added to “${t.title}”` : `Lyrics added to “${t.title}” (not timed)`); } catch (e) { toast.error(e); }
  };
  const fileInput = useRef<HTMLInputElement>(null);
  const dirInput = useRef<HTMLInputElement>(null);
  const player = usePlayer();

  const reload = useCallback(async () => {
    const [t, p] = await Promise.all([listTracks(), listPlaylists()]);
    setTracks(t.sort((a, b) => a.artist.localeCompare(b.artist) || a.album.localeCompare(b.album) || (a.trackNo ?? 0) - (b.trackNo ?? 0)));
    setPlaylists(p.sort((a, b) => b.updatedAt - a.updatedAt));
    window.dispatchEvent(new Event("openfy:local-changed"));
    navigator.storage?.estimate?.().then((e) => setUsage({ usage: e.usage ?? 0, quota: e.quota ?? 0 })).catch(() => undefined);
  }, []);
  useEffect(() => { void reload().catch(() => setTracks([])); }, [reload]);

  const doImport = async (files: File[]) => {
    if (!files.length) return;
    setResult(null);
    setProgress([0, files.length]);
    try {
      const r = await importFiles(files, (d, t) => setProgress([d, t]));
      setResult(r);
      toast.success(`Imported ${r.added.length} track${r.added.length === 1 ? "" : "s"}`);
      await reload();
    } catch (e) { toast.error(e); } finally { setProgress(null); }
  };

  const filtered = useMemo(() => {
    if (!tracks) return [];
    const n = q.trim().toLowerCase();
    return tracks.filter((t) => (!filter || (filter.kind === "album" ? t.album === filter.value : t.artist === filter.value)) && (!n || `${t.title} ${t.artist} ${t.album} ${t.genre ?? ""}`.toLowerCase().includes(n)));
  }, [tracks, q, filter]);
  const albums = useMemo(() => groupBy(tracks ?? [], (t) => t.album), [tracks]);
  const artists = useMemo(() => groupBy(tracks ?? [], (t) => t.artist), [tracks]);
  const dupes = useMemo(() => findLikelyDuplicates(tracks ?? []), [tracks]);

  const play = (list: LocalTrack[], i: number, label = "Local files") => {
    const playable = list.filter((t) => browserCanPlay(t.mime));
    const target = list[i]!;
    if (!browserCanPlay(target.mime)) return toast.error(`Your browser can't play ${target.mime} files.`);
    player.playTracks(playable.map(fromLocal), playable.indexOf(target), { type: "local", label, href: "/local" });
  };
  const remove = async (ids: string[]) => {
    if (!confirm(`Remove ${ids.length} track${ids.length > 1 ? "s" : ""} from your local library? The original files on your disk are not touched.`)) return;
    await deleteTracks(ids);
    await reload();
  };
  const addToPlaylist = async (p: LocalPlaylist, ids: string[]) => {
    await savePlaylist({ ...p, trackIds: [...p.trackIds, ...ids.filter((x) => !p.trackIds.includes(x))], updatedAt: Date.now() });
    toast.success(`Added to ${p.title}`);
    await reload();
  };
  const createPlaylist = async () => {
    if (!plName.trim() || !newPl) return;
    await savePlaylist({ id: crypto.randomUUID(), title: plName.trim().slice(0, 100), trackIds: newPl, createdAt: Date.now(), updatedAt: Date.now() });
    setNewPl(null);
    setPlName("");
    await reload();
    setTab("playlists");
  };
  const cur = player.queue[player.index];
  const mods = useMods((m) => m.mods);

  const row = (t: LocalTrack, i: number, list: LocalTrack[], label?: string) => {
    const supported = browserCanPlay(t.mime);
    const isCur = cur?.source === "local" && cur.id === t.id;
    const mod = mods[`local:${t.id}`];
    return (
      <div key={t.id} className={cn("group grid h-13 grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 hover:bg-white/[0.05] md:grid-cols-[2.5rem_minmax(0,1fr)_minmax(0,0.7fr)_auto]", isCur && "bg-white/[0.04]")} onDoubleClick={() => play(list, i, label)}>
        <button aria-label={`Play ${t.title}`} onClick={() => (isCur ? player.toggle() : play(list, i, label))} className="relative">
          <Cover src={mod?.cover ?? (t.hasCover ? `local-cover:${t.id}` : `/api/v1/art/album/${encodeURIComponent(t.album)}`)} alt="" className="size-10" rounded="rounded-md" />
          <span className="absolute inset-0 hidden place-items-center rounded-md bg-black/50 group-hover:grid">{isCur && player.status === "playing" ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current" />}</span>
        </button>
        <div className="min-w-0">
          <p className={cn("truncate text-sm font-medium", isCur && "text-accent")}>{mod?.title ?? t.title}</p>
          <p className="flex items-center gap-1.5 truncate text-xs text-muted">{mod?.artist ?? t.artist}{mod && <EditedMark original={t} source="local" />}{t.missing.length > 0 && <Badge tone="warn">inferred {t.missing.join(", ")}</Badge>}{!supported && <Badge tone="danger">unsupported</Badge>}{t.lossless && <Badge>lossless</Badge>}</p>
        </div>
        <p className="hidden truncate text-sm text-muted md:block">{t.album}</p>
        <div className="flex items-center gap-1">
          <span className="hidden w-12 text-right text-xs tabular-nums text-muted sm:inline">{formatDuration(t.durationMs)}</span>
          <Menu items={[
            { label: "Play next", icon: <Plus />, onClick: () => player.addToQueue([fromLocal(t)], "next") },
            { label: "Add to queue", icon: <Plus />, onClick: () => player.addToQueue([fromLocal(t)]) },
            ...playlists.map((p) => ({ label: `Add to ${p.title}`, icon: <ListPlus />, onClick: () => void addToPlaylist(p, [t.id]) })),
            { label: "New local playlist…", icon: <ListPlus />, onClick: () => setNewPl([t.id]) },
            { label: "Add lyrics (.lrc or text)…", icon: <FileText />, onClick: () => pickLyrics(t) },
            { label: "Remove imported lyrics", icon: <FileText />, onClick: () => void removeImportedLyrics(t.id).then(() => toast.info("Imported lyrics removed")), hidden: !loadImportedLyrics(t.id) },
            { label: "File info", icon: <FileAudio />, onClick: () => setInfo(t) },
            { label: "Customize display…", icon: <PencilLine />, onClick: () => useMods.getState().edit({ key: `local:${t.id}`, title: t.title, artist: t.artist, coverUrl: t.hasCover ? `local-cover:${t.id}` : `/api/v1/art/album/${encodeURIComponent(t.album)}`, source: "local" }) },
            { label: "Remove from library", icon: <Trash2 />, danger: true, onClick: () => void remove([t.id]) },
          ]} />
        </div>
      </div>
    );
  };

  return (
    <div
      className="space-y-6 pt-2"
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }}
      onDrop={(e) => { e.preventDefault(); setDrag(false); void doImport([...e.dataTransfer.files]); }}
    >
      <PageHeader eyebrow="Your files, your device" title="Local Files" actions={<>
        <Button variant="primary" icon={<Upload className="size-4" />} onClick={() => fileInput.current?.click()}>Import files</Button>
        <Button variant="outline" icon={<FolderOpen className="size-4" />} onClick={() => dirInput.current?.click()}>Import folder</Button>
      </>}>MP3, WAV, FLAC, OGG/Opus, AAC/M4A — whatever your browser can decode.</PageHeader>
      <input ref={fileInput} type="file" multiple accept="audio/*,.mp3,.wav,.flac,.ogg,.oga,.opus,.m4a,.aac" className="hidden" onChange={(e) => { void doImport([...(e.target.files ?? [])]); e.target.value = ""; }} />
      <input ref={lrcInput} type="file" accept=".lrc,.txt,text/plain" className="hidden" aria-label="Choose a lyrics file" onChange={(e) => { void onLyricsFile(e.target.files?.[0]); e.target.value = ""; }} />
      <FileInfo t={info} onClose={() => setInfo(null)} />
      <input ref={dirInput} type="file" multiple className="hidden" {...({ webkitdirectory: "", directory: "" } as Record<string, string>)} onChange={(e) => { void doImport([...(e.target.files ?? [])]); e.target.value = ""; }} />

      <div className="flex items-start gap-3 rounded-2xl bg-success/10 p-4 text-sm">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-success" />
        <p><b>Private by design.</b> Imported files are stored only in this browser&apos;s storage and are never uploaded to OpenFy or anyone else. Listening to them isn&apos;t sent to your OpenFy history either.{usage && usage.quota > 0 && <span className="text-muted"> Using {(usage.usage / 1048576).toFixed(0)} MB of {(usage.quota / 1073741824).toFixed(1)} GB available.</span>}</p>
      </div>

      {drag && <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-accent/20 backdrop-blur-sm"><p className="rounded-3xl bg-elevated px-8 py-6 text-xl font-bold">Drop audio files to import</p></div>}
      {progress && (
        <div className="hairline space-y-2 rounded-2xl bg-card p-4">
          <p className="text-sm">Importing {progress[0]} / {progress[1]}… reading tags and artwork</p>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-accent transition-all" style={{ width: `${(progress[0] / Math.max(1, progress[1])) * 100}%` }} /></div>
        </div>
      )}
      {result && (result.duplicates.length > 0 || result.unsupported.length > 0 || result.failed.length > 0) && (
        <div className="flex items-start gap-3 rounded-2xl bg-amber-400/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-300" />
          <div className="space-y-1">
            {result.duplicates.length > 0 && <p>Skipped {result.duplicates.length} exact duplicate{result.duplicates.length > 1 ? "s" : ""} already in your library.</p>}
            {result.unsupported.length > 0 && <p>Ignored {result.unsupported.length} non-audio file{result.unsupported.length > 1 ? "s" : ""}.</p>}
            {result.failed.length > 0 && <p>Couldn&apos;t read: {result.failed.slice(0, 5).join(", ")}{result.failed.length > 5 ? "…" : ""}</p>}
          </div>
        </div>
      )}

      {tracks && !tracks.length && !progress ? (
        <Empty icon={<HardDrive className="size-5" />} title="Bring your own music" action={<Button variant="primary" onClick={() => fileInput.current?.click()}>Choose files</Button>}>Drag and drop audio files or a whole folder here. Tags and cover art are read automatically.</Empty>
      ) : tracks && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Tabs<Tab> value={tab} onChange={(t) => { setTab(t); setFilter(null); }} tabs={[{ id: "tracks", label: "Tracks", count: tracks.length }, { id: "recent", label: "Recently added" }, { id: "albums", label: "Albums", count: albums.length }, { id: "artists", label: "Artists", count: artists.length }, { id: "playlists", label: "Playlists", count: playlists.length }, { id: "duplicates", label: "Duplicates", count: dupes.length }]} />
            {tab === "tracks" && <div className="relative sm:w-72"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search local music" aria-label="Search local music" className="h-10 w-full rounded-full bg-white/[0.06] pl-9 pr-3 text-sm outline-none ring-1 ring-line focus:ring-accent" /></div>}
          </div>
          {tab === "tracks" && (
            <div className="space-y-3">
              {filter && <div className="flex items-center gap-2 text-sm"><Badge tone="accent">{filter.kind}: {filter.value}</Badge><button className="text-muted hover:text-fg" onClick={() => setFilter(null)}>Clear filter</button></div>}
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
                <span>{filtered.length} tracks · {formatMinutes(filtered.reduce((s, t) => s + t.durationMs, 0))}</span>
                <Button size="sm" variant="ghost" icon={<Play className="size-3.5" />} onClick={() => filtered.length && play(filtered, 0)}>Play all</Button>
                <Button size="sm" variant="ghost" icon={<ListPlus className="size-3.5" />} onClick={() => setNewPl(filtered.map((t) => t.id))} disabled={!filtered.length}>Save as playlist</Button>
              </div>
              <WindowedRows count={filtered.length} render={(i) => row(filtered[i]!, i, filtered)} />
            </div>
          )}
          {tab === "recent" && (() => {
            const recent = [...tracks].sort((a, b) => b.addedAt - a.addedAt).slice(0, 100);
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
                  <span>The {recent.length} most recently added · newest first</span>
                  <Button size="sm" variant="ghost" icon={<Play className="size-3.5" />} onClick={() => recent.length && play(recent, 0, "Recently added")}>Play all</Button>
                </div>
                <WindowedRows count={recent.length} render={(i) => row(recent[i]!, i, recent, "Recently added")} />
              </div>
            );
          })()}
          {(tab === "albums" || tab === "artists") && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {(tab === "albums" ? albums : artists).map(([name, list]) => {
                const withCover = list.find((t) => t.hasCover);
                return (
                  <button key={name} onClick={() => { setFilter({ kind: tab === "albums" ? "album" : "artist", value: name }); setTab("tracks"); }} className="rounded-2xl p-2.5 text-left transition hover:bg-white/[0.05]">
                    <Cover src={withCover ? `local-cover:${withCover.id}` : `/api/v1/art/${tab === "albums" ? "album" : "artist"}/${encodeURIComponent(name)}`} alt="" className="aspect-square w-full" rounded={tab === "artists" ? "rounded-full" : "rounded-xl"} />
                    <p className="mt-2 truncate text-sm font-semibold">{name}</p>
                    <p className="text-xs text-muted">{tab === "albums" ? list[0]!.albumArtist : `${new Set(list.map((t) => t.album)).size} albums`} · {list.length} tracks</p>
                  </button>
                );
              })}
            </div>
          )}
          {tab === "playlists" && (
            <div className="space-y-4">
              <Button size="sm" variant="outline" icon={<Plus className="size-4" />} onClick={() => setNewPl([])}>New local playlist</Button>
              {!playlists.length && <p className="text-sm text-muted">Local playlists can only contain local files and stay on this device.</p>}
              {playlists.map((p) => {
                const list = p.trackIds.map((id) => tracks.find((t) => t.id === id)).filter((t): t is LocalTrack => !!t);
                return (
                  <div key={p.id} className="hairline space-y-2 rounded-2xl bg-card p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div><p className="font-semibold">{p.title}</p><p className="text-xs text-muted">{list.length} tracks · {formatMinutes(list.reduce((s, t) => s + t.durationMs, 0))}</p></div>
                      <div className="flex gap-1">
                        <Button size="sm" variant="primary" icon={<Play className="size-3.5" />} disabled={!list.length} onClick={() => play(list, 0, p.title)}>Play</Button>
                        <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={async () => { if (confirm(`Delete ${p.title}?`)) { await deletePlaylist(p.id); await reload(); } }}>Delete</Button>
                      </div>
                    </div>
                    {list.map((t, i) => row(t, i, list, p.title))}
                  </div>
                );
              })}
            </div>
          )}
          {tab === "duplicates" && (
            dupes.length ? (
              <div className="space-y-4">
                <p className="text-sm text-muted">These look like the same song (same artist & title, durations within 2 seconds). Exact byte-identical copies are already skipped on import.</p>
                {dupes.map((g) => (
                  <div key={g[0]!.id} className="hairline space-y-1 rounded-2xl bg-card p-3">
                    {g.map((t, i) => (
                      <div key={t.id} className="flex items-center gap-3 text-sm">
                        <span className="min-w-0 flex-1 truncate">{t.title} — {t.artist} <span className="text-muted">({t.fileName}, {(t.size / 1048576).toFixed(1)} MB{t.lossless ? ", lossless" : t.bitrate ? `, ${t.bitrate} kbps` : ""})</span></span>
                        {i > 0 && <Button size="sm" variant="danger" onClick={() => void remove([t.id])}>Remove</Button>}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : <Empty title="No likely duplicates found" />
          )}
          <div className="pt-6"><Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={async () => { if (confirm("Remove ALL local files and local playlists from this browser? Your original files are not affected.")) { await clearLibrary(); await reload(); } }}>Clear local library</Button></div>
        </>
      )}

      <Dialog open={!!newPl} onClose={() => setNewPl(null)} title="New local playlist">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void createPlaylist(); }}>
          <Input label="Name" value={plName} onChange={(e) => setPlName(e.target.value)} required maxLength={100} />
          <p className="text-xs text-muted">{newPl?.length ?? 0} tracks will be added.</p>
          <Button type="submit" variant="primary" className="w-full" disabled={!plName.trim()}>Create</Button>
        </form>
      </Dialog>
    </div>
  );
}

function groupBy(tracks: LocalTrack[], key: (t: LocalTrack) => string): [string, LocalTrack[]][] {
  const m = new Map<string, LocalTrack[]>();
  for (const t of tracks) m.set(key(t), [...(m.get(key(t)) ?? []), t]);
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

/** Thousands of local files stay fast: only the rows near the viewport are rendered (52 px each). */
function WindowedRows({ count, render }: { count: number; render: (i: number) => React.ReactNode }) {
  const win = useWindowedList(count, 52);
  return (
    <div ref={win.ref}>
      {win.before > 0 && <div aria-hidden style={{ height: win.before }} />}
      {Array.from({ length: win.end - win.start }, (_, k) => render(win.start + k))}
      {win.after > 0 && <div aria-hidden style={{ height: win.after }} />}
    </div>
  );
}
