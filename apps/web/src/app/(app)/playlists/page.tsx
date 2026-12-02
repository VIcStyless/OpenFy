"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import { normalizeSearch, type PlaylistDTO, type SmartPlaylistRules } from "@openfy/shared";
import { FileUp, ListMusic, Pin, Plus, Search, Wand2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { PlaylistCard } from "@/components/music";
import { ImportDialog } from "@/components/playlist-tools";
import { DEFAULT_RULES, SmartRulesEditor } from "@/components/smart-rules";
import { Button, Dialog, Empty, Input, PageHeader, Skeleton, Switch, Textarea } from "@/components/ui";
import { playPlaylist } from "@/lib/actions";
import { api, useApi } from "@/lib/api";
import { useMe } from "@/lib/session";
import { toast } from "@/lib/toast";

export default function PlaylistsPage() {
  return <Suspense><Playlists /></Suspense>;
}

function Playlists() {
  const { me, loading } = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const { data, mutate } = useApi<{ items: PlaylistDTO[] }>(me ? "playlists" : null);
  const [mode, setMode] = useState<"normal" | "smart" | null>(null);
  const [importing, setImporting] = useState(false);
  const [f, setF] = useState({ title: "", description: "", isPublic: true, isCollaborative: false });
  const [rules, setRules] = useState<SmartPlaylistRules>(DEFAULT_RULES);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<"updated" | "created" | "title" | "size">("updated");
  // /playlists?import=1 opens the import dialog (linked from Home's "Start here").
  useEffect(() => { if (params.get("import") === "1" && me) setImporting(true); }, [params, me]);
  if (!loading && !me) return <div className="pt-6"><Empty icon={<ListMusic className="size-5" />} title="Sign in to create playlists" action={<Link href="/login?next=/playlists" className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-semibold text-bg">Sign in</Link>} /></div>;
  const create = async () => {
    setBusy(true);
    try {
      const { playlist } = await api<{ playlist: PlaylistDTO }>("playlists", { body: { ...f, smartRules: mode === "smart" ? rules : null } });
      await mutate();
      setMode(null);
      setF({ title: "", description: "", isPublic: true, isCollaborative: false });
      router.push(`/playlist/${playlist.id}`);
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-6 pt-2">
      <PageHeader eyebrow="Create & manage" title="Playlists" actions={<>
        <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setMode("normal")}>New playlist</Button>
        <Button variant="outline" icon={<Wand2 className="size-4" />} onClick={() => setMode("smart")}>New smart playlist</Button>
        <Button variant="ghost" icon={<FileUp className="size-4" />} onClick={() => setImporting(true)}>Import</Button>
        <ImportDialog open={importing} onClose={() => setImporting(false)} />
      </>}>Playlists you own. Smart playlists update themselves from rules.</PageHeader>
      {!data && <Skeleton className="h-64" />}
      {data && !data.items.length && <Empty icon={<ListMusic className="size-5" />} title="No playlists yet" action={<Button variant="primary" onClick={() => setMode("normal")}>Create your first playlist</Button>} />}
      {data && !!data.items.length && (() => {
        const words = normalizeSearch(filter).split(" ").filter(Boolean);
        const order: Record<typeof sort, (a: PlaylistDTO, b: PlaylistDTO) => number> = {
          updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
          created: (a, b) => b.createdAt.localeCompare(a.createdAt),
          title: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
          size: (a, b) => b.trackCount - a.trackCount,
        };
        const shown = data.items.filter((p) => { const hay = normalizeSearch(`${p.title} ${p.description} ${p.folder ?? ""}`); return words.every((w) => hay.includes(w)); }).sort(order[sort]);
        const pins = me?.settings.pinnedPlaylists ?? [];
        const pinned = pins.map((id) => shown.find((p) => p.id === id)).filter((p): p is PlaylistDTO => !!p);
        const rest = shown.filter((p) => !pins.includes(p.id));
        const grid = (list: PlaylistDTO[]) => <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">{list.map((p) => <PlaylistCard key={p.id} playlist={p} onPlay={() => void playPlaylist(p.id, p.title)} />)}</div>;
        return (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a playlist" aria-label="Find a playlist" className="h-9 w-full rounded-full bg-white/[0.06] pl-9 pr-3 text-sm outline-none ring-1 ring-line focus:ring-accent" />
              </div>
              <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort playlists" className="h-9 rounded-full bg-white/[0.06] px-3 text-sm outline-none ring-1 ring-line focus:ring-accent [&>option]:bg-surface">
                <option value="updated">Recently updated</option>
                <option value="created">Recently created</option>
                <option value="title">Title A–Z</option>
                <option value="size">Most songs</option>
              </select>
              <span className="text-xs text-muted">{shown.length} of {data.items.length}</span>
            </div>
            {pinned.length > 0 && <section className="space-y-3"><h2 className="flex items-center gap-2 text-sm font-semibold"><Pin className="size-4 text-accent" />Pinned</h2>{grid(pinned)}</section>}
            {rest.length > 0 ? <section className="space-y-3">{pinned.length > 0 && <h2 className="text-sm font-semibold">All playlists</h2>}{grid(rest)}</section>
              : !pinned.length && <Empty icon={<Search className="size-5" />} title={`No playlists match “${filter}”`} />}
          </div>
        );
      })()}
      <Dialog open={!!mode} onClose={() => setMode(null)} title={mode === "smart" ? "New smart playlist" : "New playlist"} wide={mode === "smart"}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <Input label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required maxLength={100} />
          <Textarea label="Description" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={500} />
          <div className="flex items-center justify-between text-sm"><span>Public — visible on your profile and in search</span><Switch label="Public" checked={f.isPublic} onChange={(v) => setF({ ...f, isPublic: v })} /></div>
          {mode === "normal" && <div className="flex items-center justify-between text-sm"><span>Collaborative — anyone who can see it can add songs</span><Switch label="Collaborative" checked={f.isCollaborative} onChange={(v) => setF({ ...f, isCollaborative: v })} /></div>}
          {mode === "smart" && <SmartRulesEditor value={rules} onChange={setRules} />}
          <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={!f.title.trim()}>Create</Button>
        </form>
      </Dialog>
    </div>
  );
}
