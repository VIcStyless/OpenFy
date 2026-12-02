"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Playlist tools: export (M3U, XSPF, CSV, OpenFy JSON), version history with restore, and import.

import { EXPORT_FORMATS, timeAgo } from "@openfy/shared";
import { Download, FileUp, History, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api, useApi } from "@/lib/api";
import { useSources } from "@/lib/sources";
import { toast } from "@/lib/toast";
import { Badge, Button, Dialog, Input, Skeleton, Textarea } from "./ui";

export function ExportDialog({ playlistId, open, onClose }: { playlistId: string; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Export playlist">
      <div className="space-y-2">
        {EXPORT_FORMATS.map((f) => (
          <a key={f.id} href={`/api/v1/playlists/${playlistId}/export?format=${f.id}`} download onClick={() => setTimeout(onClose, 300)}
            className="flex items-center justify-between gap-3 rounded-xl p-3 ring-1 ring-line transition hover:bg-white/[0.05]">
            <span><span className="block text-sm font-semibold">{f.label.split(" (")[0]}</span><span className="text-xs text-muted">{f.label.match(/\((.*)\)/)?.[1]}</span></span>
            <Download className="size-4 text-muted" />
          </a>
        ))}
        <p className="pt-1 text-xs text-muted">OpenFy songs link to their OpenFy stream; YouTube Music and Audius songs link to their pages. Re-import the OpenFy JSON file to get an exact copy.</p>
      </div>
    </Dialog>
  );
}

interface Revision { id: string; summary: string; createdAt: string; title: string; trackCount: number; by: { username: string; displayName: string } | null }

export function HistoryDialog({ playlistId, open, onClose, canRestore, onRestored }: { playlistId: string; open: boolean; onClose: () => void; canRestore: boolean; onRestored: () => void }) {
  const { data, mutate } = useApi<{ items: Revision[] }>(open ? `playlists/${playlistId}/revisions` : null, { revalidateOnMount: true });
  const [busy, setBusy] = useState<string | null>(null);
  const restore = async (r: Revision) => {
    if (!confirm(`Restore "${r.title}" as it was ${timeAgo(r.createdAt)} (${r.trackCount} songs)? The current version stays in the history.`)) return;
    setBusy(r.id);
    try {
      const res = await api<{ restored: number; skipped: number }>(`playlists/${playlistId}/revisions/${r.id}`, { method: "POST" });
      toast.success(`Restored ${res.restored} songs${res.skipped ? ` (${res.skipped} no longer available)` : ""}`);
      await mutate();
      onRestored();
    } catch (e) { toast.error(e); } finally { setBusy(null); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Version history">
      {!data ? <div className="space-y-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div> : !data.items.length ? (
        <p className="text-sm text-muted">No changes yet. Every time songs are added, removed or moved, or the playlist is renamed, a version is saved here.</p>
      ) : (
        <ol className="max-h-[60vh] space-y-1 overflow-y-auto pr-1">
          {data.items.map((r, i) => (
            <li key={r.id} className="flex items-center gap-3 rounded-xl p-2.5 hover:bg-white/[0.04]">
              <History className="size-4 shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{r.summary}{i === 0 && <Badge tone="accent" className="ml-2">Current</Badge>}</p>
                <p className="truncate text-xs text-muted">{timeAgo(r.createdAt)}{r.by ? ` · ${r.by.displayName}` : ""} · {r.trackCount} songs</p>
              </div>
              {canRestore && i > 0 && <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} loading={busy === r.id} disabled={!!busy} onClick={() => void restore(r)}>Restore</Button>}
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  );
}

interface ImportResult { playlist: { id: string; title: string }; added: number; total: number; unmatched: string[]; searchLimitReached: boolean }

export function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const src = useSources();
  const reset = () => { setTitle(""); setContent(""); setResult(null); };
  const run = async () => {
    setBusy(true);
    try {
      setResult(await api<ImportResult>(`playlists/import?${src.param}`, { body: { content, ...(title.trim() ? { title: title.trim() } : {}) } }));
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const loadFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 300_000) return toast.error("That file is too large (300 KB max).");
    setContent(await f.text());
    if (!title) setTitle(f.name.replace(/\.(m3u8?|csv|txt|json|xspf)$/i, ""));
  };
  return (
    <Dialog open={open} onClose={() => { onClose(); reset(); }} title="Import a playlist">
      {result ? (
        <div className="space-y-4">
          <p className="text-sm"><span className="font-semibold">{result.added} of {result.total}</span> songs added to <span className="font-semibold">{result.playlist.title}</span>.</p>
          {result.unmatched.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted">Not found ({result.unmatched.length}){result.searchLimitReached ? " — only the first 100 searches per import are tried; import the rest separately" : ""}</p>
              <ul className="max-h-40 space-y-0.5 overflow-y-auto rounded-xl bg-white/[0.04] p-2 text-xs text-muted">{result.unmatched.map((u, i) => <li key={i} className="truncate">{u}</li>)}</ul>
            </div>
          )}
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => { onClose(); reset(); router.push(`/playlist/${result.playlist.id}`); }}>Open playlist</Button>
            <Button variant="ghost" onClick={reset}>Import another</Button>
          </div>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(); }}>
          <Input label="Name" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Imported playlist" />
          <Textarea label="Songs" value={content} onChange={(e) => setContent(e.target.value)} rows={7} placeholder={"One per line: Artist - Title, a YouTube or Audius link\n…or choose an M3U, CSV or OpenFy JSON file"} />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" icon={<FileUp className="size-4" />} onClick={() => file.current?.click()}>Choose file</Button>
            <input ref={file} type="file" accept=".m3u,.m3u8,.csv,.txt,.json,text/plain,text/csv,application/json,audio/x-mpegurl" className="hidden" onChange={(e) => void loadFile(e.target.files?.[0])} />
            <span className="text-xs text-muted">{src.audius
              ? "Songs are matched with OpenFy, Audius and YouTube Music. Links from other services can't be read."
              : "Songs are matched with OpenFy and YouTube Music. YouTube allows this server a limited number of searches per day, so each import looks up at most 15 songs by name (links are always added). Links from other services can't be read."}</span>
          </div>
          <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={!content.trim()}>{busy ? "Matching songs…" : "Import"}</Button>
        </form>
      )}
    </Dialog>
  );
}
