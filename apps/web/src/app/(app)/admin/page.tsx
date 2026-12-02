"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Admin & Studio. UI is filtered by permission for convenience only — every endpoint enforces
// role-based access on the server.
import { GENRES, LICENSES, LICENSE_CODES, MOODS, compactNumber, formatDuration, timeAgo, type TrackDTO } from "@openfy/shared";
import { Activity, AlertOctagon, Database, FileAudio, Flag, HardDrive, Library, ScrollText, Shield, Upload, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Columns } from "@/components/charts";
import { Badge, Button, Cover, Dialog, Empty, Input, PageHeader, Select, Skeleton, Tabs, Textarea, cn } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { usePlayer } from "@/lib/player";
import { useMe } from "@/lib/session";
import { toast } from "@/lib/toast";

type Tab = "overview" | "users" | "catalog" | "upload" | "review" | "reports" | "logs" | "storage";
const mb = (b: number) => (b > 1073741824 ? `${(b / 1073741824).toFixed(2)} GB` : `${(b / 1048576).toFixed(1)} MB`);

function Stat({ icon, label, value, tone }: { icon: ReactNode; label: string; value: string | number; tone?: "warn" }) {
  return <div className="hairline rounded-2xl bg-card p-4"><p className="flex items-center gap-2 text-xs text-muted">{icon}{label}</p><p className={cn("mt-1 text-2xl font-black tabular-nums", tone === "warn" && "text-amber-300")}>{value}</p></div>;
}

function Overview() {
  const { data } = useApi<{ counts: Record<string, number>; series: { day: string; plays: number; listeners: number }[]; topTracks: (TrackDTO & { weekPlays: number })[]; system: Record<string, string | number> }>("admin/overview", { refreshInterval: 30_000 });
  const { data: health } = useApi<{ status: string; db: string; dbLatencyMs: number }>("health", { refreshInterval: 30_000 });
  if (!data) return <Skeleton className="h-96" />;
  const c = data.counts;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat icon={<Users className="size-3.5" />} label="Users" value={c.users!} />
        <Stat icon={<Activity className="size-3.5" />} label="Active today" value={c.dau!} />
        <Stat icon={<FileAudio className="size-3.5" />} label="Plays (24h)" value={compactNumber(c.plays24!)} />
        <Stat icon={<FileAudio className="size-3.5" />} label="Plays (7d)" value={compactNumber(c.plays7!)} />
        <Stat icon={<Library className="size-3.5" />} label="Tracks" value={c.tracks!} />
        <Stat icon={<Users className="size-3.5" />} label="Signups (7d)" value={c.signups7!} />
        <Stat icon={<Flag className="size-3.5" />} label="Open reports" value={c.openReports!} tone={c.openReports ? "warn" : undefined} />
        <Stat icon={<Upload className="size-3.5" />} label="Pending uploads" value={c.pendingUploads!} tone={c.pendingUploads ? "warn" : undefined} />
        <Stat icon={<AlertOctagon className="size-3.5" />} label="Errors (24h)" value={c.errors24!} tone={c.errors24 ? "warn" : undefined} />
        <Stat icon={<Activity className="size-3.5" />} label="Live rooms" value={c.activeRooms!} />
        <Stat icon={<Library className="size-3.5" />} label="Artists / albums" value={`${c.artists} / ${c.albums}`} />
        <Stat icon={<Library className="size-3.5" />} label="Playlists" value={c.playlists!} />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="hairline rounded-3xl bg-card p-5">
          <h3 className="mb-4 text-sm font-semibold">Plays per day · last 30 days</h3>
          <Columns caption="Plays per day" height={180} data={data.series.map((s) => ({ label: s.day, value: s.plays, display: `${s.plays} plays · ${s.listeners} listeners` }))} xTicks={(d, i) => (i % 5 === 0 ? d.label.slice(5) : null)} />
        </div>
        <div className="hairline space-y-3 rounded-3xl bg-card p-5">
          <h3 className="text-sm font-semibold">System health</h3>
          <dl className="space-y-2 text-sm">
            {[["Status", health?.status === "ok" ? "Healthy" : health?.status ?? "…"], ["Database", `${health?.db ?? "…"} · ${data.system.dbLatencyMs} ms`], ["Storage driver", data.system.storageDriver], ["Node.js", data.system.node], ["Uptime", `${Math.round(Number(data.system.uptimeSec) / 60)} min`], ["Memory (RSS / heap)", `${data.system.rssMb} / ${data.system.heapMb} MB`]].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="flex items-center gap-1.5">{k === "Status" && <span className={cn("size-2 rounded-full", health?.status === "ok" ? "bg-success" : "bg-danger")} />}{v}</dd></div>
            ))}
          </dl>
        </div>
      </div>
      <div className="hairline rounded-3xl bg-card p-5">
        <h3 className="mb-3 text-sm font-semibold">Top tracks this week</h3>
        {data.topTracks.map((t) => <div key={t.id} className="flex items-center gap-3 py-1.5 text-sm"><Cover src={t.coverUrl} alt="" className="size-9" rounded="rounded-md" /><span className="min-w-0 flex-1 truncate">{t.title} <span className="text-muted">· {t.artist.name}</span></span><span className="tabular-nums text-muted">{t.weekPlays} plays</span></div>)}
      </div>
    </div>
  );
}

type AdminUser = { id: string; username: string; displayName: string; email: string; role: string; status: string; plan: string; createdAt: string; lastSeenAt: string | null; plays: number; playlists: number; avatarUrl: string };
function UsersAdmin({ canRoles }: { canRoles: boolean }) {
  const [q, setQ] = useState("");
  const [d, setD] = useState("");
  useEffect(() => { const t = setTimeout(() => setD(q), 250); return () => clearTimeout(t); }, [q]);
  const { data, mutate } = useApi<{ items: AdminUser[]; total: number }>(`admin/users?limit=50${d ? `&q=${encodeURIComponent(d)}` : ""}`);
  const update = async (id: string, patch: Record<string, string>) => { try { await api(`admin/users/${id}`, { method: "PATCH", body: patch }); await mutate(); toast.success("User updated"); } catch (e) { toast.error(e); } };
  return (
    <div className="space-y-4">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search username, name or email" aria-label="Search users" className="h-10 w-full max-w-sm rounded-full bg-white/[0.06] px-4 text-sm outline-none ring-1 ring-line focus:ring-accent" />
      {!data ? <Skeleton className="h-64" /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted"><tr><th className="p-2">User</th><th className="p-2">Role</th><th className="p-2">Status</th><th className="p-2">Activity</th><th className="p-2">Joined</th></tr></thead>
            <tbody className="divide-y divide-line">
              {data.items.map((u) => (
                <tr key={u.id}>
                  <td className="p-2"><Link href={`/u/${u.username}`} className="flex items-center gap-2"><Cover src={u.avatarUrl} alt="" className="size-8" rounded="rounded-full" /><span><span className="block font-medium">{u.displayName}</span><span className="text-xs text-muted">@{u.username} · {u.email}</span></span></Link></td>
                  <td className="p-2">
                    <select aria-label={`Role for ${u.username}`} disabled={!canRoles} value={u.role} onChange={(e) => void update(u.id, { role: e.target.value })} className="h-8 rounded-lg bg-white/[0.06] px-2 text-xs ring-1 ring-line disabled:opacity-60 [&>option]:bg-surface">
                      {["USER", "ARTIST", "MODERATOR", "ADMIN"].map((r) => <option key={r}>{r}</option>)}
                    </select>
                  </td>
                  <td className="p-2"><Button size="sm" variant={u.status === "ACTIVE" ? "ghost" : "danger"} onClick={() => void update(u.id, { status: u.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" })}>{u.status === "ACTIVE" ? "Active · suspend" : "Suspended · restore"}</Button></td>
                  <td className="p-2 text-xs text-muted">{u.plays} plays · {u.playlists} playlists{u.lastSeenAt ? ` · seen ${timeAgo(u.lastSeenAt)}` : ""}</td>
                  <td className="p-2 text-xs text-muted">{new Date(u.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted">{data.total} users</p>
        </div>
      )}
    </div>
  );
}

type AdminArtist = { id: string; name: string; slug: string; bio: string; country: string | null; verified: boolean; hue: number; imageUrl: string; linkedUser: string | null; tracks: number; albums: number; followers: number };
type AdminAlbum = { id: string; title: string; slug: string; type: string; releaseDate: string; label: string; description: string; hue: number; coverUrl: string; artist: { id: string; name: string }; tracks: number };

function Catalog({ canWrite, canPublish }: { canWrite: boolean; canPublish: boolean }) {
  const [sub, setSub] = useState<"tracks" | "artists" | "albums">("tracks");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const { data: tracks, mutate: mt } = useApi<{ items: (TrackDTO & { audioSize: number; audioMime: string })[]; total: number }>(sub === "tracks" ? `admin/tracks?limit=100${q ? `&q=${encodeURIComponent(q)}` : ""}${status ? `&status=${status}` : ""}` : null);
  const { data: artists, mutate: ma } = useApi<{ items: AdminArtist[] }>("admin/artists");
  const { data: albums, mutate: mal } = useApi<{ items: AdminAlbum[] }>(sub === "albums" ? "admin/albums" : null);
  const [editTrack, setEditTrack] = useState<(TrackDTO & { audioSize: number }) | null>(null);
  const [artistForm, setArtistForm] = useState<Partial<AdminArtist> & { linkUsername?: string } | null>(null);
  const [albumForm, setAlbumForm] = useState<Partial<AdminAlbum> & { artistId?: string } | null>(null);
  const playDTOs = usePlayer((s) => s.playDTOs);
  const setTrackStatus = async (id: string, s: string) => { try { await api(`admin/tracks/${id}`, { method: "PATCH", body: { status: s } }); await mt(); toast.success(`Track ${s.toLowerCase()}`); } catch (e) { toast.error(e); } };
  const deleteTrack = async (t: TrackDTO) => { if (!confirm(`Delete “${t.title}” permanently (including its audio file)?`)) return; try { await api(`admin/tracks/${t.id}`, { method: "DELETE" }); await mt(); } catch (e) { toast.error(e); } };
  const saveArtist = async () => {
    if (!artistForm) return;
    const body = { name: artistForm.name, bio: artistForm.bio ?? "", country: artistForm.country || null, verified: !!artistForm.verified, hue: artistForm.hue ?? 262, ...(artistForm.id ? { linkUsername: artistForm.linkUsername ?? undefined } : {}) };
    try { await api(artistForm.id ? `admin/artists/${artistForm.id}` : "admin/artists", { method: artistForm.id ? "PATCH" : "POST", body }); setArtistForm(null); await ma(); toast.success("Artist saved"); } catch (e) { toast.error(e); }
  };
  const saveAlbum = async () => {
    if (!albumForm) return;
    const body = { title: albumForm.title, artistId: albumForm.artistId ?? albumForm.artist?.id, type: albumForm.type ?? "ALBUM", releaseDate: albumForm.releaseDate ?? new Date().toISOString().slice(0, 10), label: albumForm.label ?? "Independent", description: albumForm.description ?? "", hue: albumForm.hue ?? 262 };
    try { await api(albumForm.id ? `admin/albums/${albumForm.id}` : "admin/albums", { method: albumForm.id ? "PATCH" : "POST", body }); setAlbumForm(null); await mal(); toast.success("Album saved"); } catch (e) { toast.error(e); }
  };
  const uploadCover = async (albumId: string, file: File) => {
    const form = new FormData(); form.append("file", file);
    try { await api(`admin/albums/${albumId}/cover`, { form }); await mal(); toast.success("Cover updated"); } catch (e) { toast.error(e); }
  };
  return (
    <div className="space-y-4">
      <Tabs<"tracks" | "artists" | "albums"> value={sub} onChange={setSub} tabs={[{ id: "tracks", label: "Tracks", count: tracks?.total }, { id: "artists", label: "Artists", count: artists?.items.length }, { id: "albums", label: "Albums" }]} />
      {sub === "tracks" && (
        <>
          <div className="flex flex-wrap gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tracks" aria-label="Search tracks" className="h-10 w-full max-w-xs rounded-full bg-white/[0.06] px-4 text-sm outline-none ring-1 ring-line focus:ring-accent" />
            <select aria-label="Status filter" value={status} onChange={(e) => setStatus(e.target.value)} className="h-10 rounded-full bg-white/[0.06] px-3 text-sm ring-1 ring-line [&>option]:bg-surface"><option value="">All statuses</option><option>PUBLISHED</option><option>DRAFT</option><option>TAKEDOWN</option></select>
          </div>
          {!tracks ? <Skeleton className="h-64" /> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-muted"><tr><th className="p-2">Track</th><th className="p-2">Meta</th><th className="p-2">License</th><th className="p-2">Status</th><th className="p-2" /></tr></thead>
                <tbody className="divide-y divide-line">
                  {tracks.items.map((t) => (
                    <tr key={t.id}>
                      <td className="p-2"><button className="flex items-center gap-2 text-left" onClick={() => playDTOs([t], 0, { type: "admin", label: "Admin preview" })}><Cover src={t.coverUrl} alt="" className="size-9" rounded="rounded-md" /><span><span className="block font-medium">{t.title}</span><span className="text-xs text-muted">{t.artist.name}{t.album ? ` · ${t.album.title}` : ""}</span></span></button></td>
                      <td className="p-2 text-xs text-muted">{formatDuration(t.durationMs)} · {t.bpm ? `${Math.round(t.bpm)} BPM` : "—"} · {t.camelotKey ?? "—"} · {t.audioMime.replace("audio/", "")} · {mb(t.audioSize)}</td>
                      <td className="p-2 text-xs"><span className="text-fg">{t.license.replace(/_/g, " ")}</span><span className="block text-muted">{t.licenseHolder}</span></td>
                      <td className="p-2"><Badge tone={t.status === "PUBLISHED" ? "success" : t.status === "TAKEDOWN" ? "danger" : "warn"}>{t.status}</Badge></td>
                      <td className="p-2"><div className="flex justify-end gap-1">
                        {canWrite && <Button size="sm" variant="ghost" onClick={() => setEditTrack(t)}>Edit</Button>}
                        {canPublish && t.status !== "PUBLISHED" && <Button size="sm" variant="ghost" onClick={() => void setTrackStatus(t.id, "PUBLISHED")}>Publish</Button>}
                        {canPublish && t.status === "PUBLISHED" && <Button size="sm" variant="ghost" onClick={() => void setTrackStatus(t.id, "TAKEDOWN")}>Take down</Button>}
                        {canWrite && <Button size="sm" variant="danger" onClick={() => void deleteTrack(t)}>Delete</Button>}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {sub === "artists" && (
        <div className="space-y-3">
          {canWrite && <Button size="sm" variant="primary" onClick={() => setArtistForm({ name: "", bio: "", hue: 262 })}>New artist</Button>}
          <div className="grid gap-3 md:grid-cols-2">
            {artists?.items.map((a) => (
              <div key={a.id} className="hairline flex items-center gap-3 rounded-2xl bg-card p-3">
                <Cover src={a.imageUrl} alt="" className="size-12" rounded="rounded-full" />
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{a.name} {a.verified && <Badge tone="accent">verified</Badge>}</p><p className="text-xs text-muted">{a.tracks} tracks · {a.albums} releases · {a.followers} followers{a.linkedUser ? ` · @${a.linkedUser}` : ""}</p></div>
                {canWrite && <Button size="sm" variant="ghost" onClick={() => setArtistForm({ ...a, linkUsername: a.linkedUser ?? "" })}>Edit</Button>}
              </div>
            ))}
          </div>
        </div>
      )}
      {sub === "albums" && (
        <div className="space-y-3">
          {canWrite && <Button size="sm" variant="primary" onClick={() => setAlbumForm({ title: "", type: "ALBUM", releaseDate: new Date().toISOString().slice(0, 10), label: "Independent", hue: 262, artistId: artists?.items[0]?.id })}>New album</Button>}
          <div className="grid gap-3 md:grid-cols-2">
            {albums?.items.map((a) => (
              <div key={a.id} className="hairline flex items-center gap-3 rounded-2xl bg-card p-3">
                <Cover src={a.coverUrl} alt="" className="size-14" rounded="rounded-lg" />
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{a.title}</p><p className="text-xs text-muted">{a.artist.name} · {a.type} · {new Date(a.releaseDate).getFullYear()} · {a.tracks} tracks</p></div>
                {canWrite && <label className="cursor-pointer text-xs text-muted hover:text-fg">Cover<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && void uploadCover(a.id, e.target.files[0])} /></label>}
                {canWrite && <Button size="sm" variant="ghost" onClick={() => setAlbumForm({ ...a, artistId: a.artist.id, releaseDate: a.releaseDate.slice(0, 10) })}>Edit</Button>}
              </div>
            ))}
          </div>
        </div>
      )}
      <Dialog open={!!artistForm} onClose={() => setArtistForm(null)} title={artistForm?.id ? "Edit artist" : "New artist"}>
        {artistForm && <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void saveArtist(); }}>
          <Input label="Name" value={artistForm.name ?? ""} onChange={(e) => setArtistForm({ ...artistForm, name: e.target.value })} required />
          <Textarea label="Bio" value={artistForm.bio ?? ""} onChange={(e) => setArtistForm({ ...artistForm, bio: e.target.value })} />
          <Input label="Country" value={artistForm.country ?? ""} onChange={(e) => setArtistForm({ ...artistForm, country: e.target.value })} />
          {artistForm.id && <Input label="Linked OpenFy username (grants Artist role & upload access)" value={artistForm.linkUsername ?? ""} onChange={(e) => setArtistForm({ ...artistForm, linkUsername: e.target.value })} />}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[var(--ofy-accent)]" checked={!!artistForm.verified} onChange={(e) => setArtistForm({ ...artistForm, verified: e.target.checked })} />Verified</label>
          <Button type="submit" variant="primary" className="w-full">Save</Button>
        </form>}
      </Dialog>
      <Dialog open={!!albumForm} onClose={() => setAlbumForm(null)} title={albumForm?.id ? "Edit album" : "New album"}>
        {albumForm && <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void saveAlbum(); }}>
          <Input label="Title" value={albumForm.title ?? ""} onChange={(e) => setAlbumForm({ ...albumForm, title: e.target.value })} required />
          <Select label="Artist" value={albumForm.artistId} onChange={(e) => setAlbumForm({ ...albumForm, artistId: e.target.value })}>{artists?.items.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Type" value={albumForm.type} onChange={(e) => setAlbumForm({ ...albumForm, type: e.target.value })}>{["ALBUM", "EP", "SINGLE", "COMPILATION"].map((t) => <option key={t}>{t}</option>)}</Select>
            <Input label="Release date" type="date" value={albumForm.releaseDate?.slice(0, 10) ?? ""} onChange={(e) => setAlbumForm({ ...albumForm, releaseDate: e.target.value })} />
          </div>
          <Input label="Label" value={albumForm.label ?? ""} onChange={(e) => setAlbumForm({ ...albumForm, label: e.target.value })} />
          <Textarea label="Description" value={albumForm.description ?? ""} onChange={(e) => setAlbumForm({ ...albumForm, description: e.target.value })} />
          <Button type="submit" variant="primary" className="w-full">Save</Button>
        </form>}
      </Dialog>
      <TrackEditor track={editTrack} onClose={() => setEditTrack(null)} onSaved={() => { setEditTrack(null); void mt(); }} />
    </div>
  );
}

function TrackEditor({ track, onClose, onSaved }: { track: TrackDTO | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Record<string, unknown>>({});
  useEffect(() => { if (track) setF({ title: track.title, bpm: track.bpm ?? "", musicalKey: track.musicalKey ?? "", energy: track.energy ?? "", genreSlug: track.genre?.slug ?? "", moodSlugs: track.moods, license: track.license, licenseHolder: track.licenseHolder, attribution: track.attribution, explicit: track.explicit }); }, [track]);
  const save = async () => {
    if (!track) return;
    const body = { ...f, bpm: f.bpm === "" ? null : Number(f.bpm), energy: f.energy === "" ? null : Number(f.energy), musicalKey: f.musicalKey || null, genreSlug: f.genreSlug || null };
    try { await api(`admin/tracks/${track.id}`, { method: "PATCH", body }); toast.success("Track updated"); onSaved(); } catch (e) { toast.error(e); }
  };
  return (
    <Dialog open={!!track} onClose={onClose} title="Edit track metadata" wide>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Input label="Title" value={String(f.title ?? "")} onChange={(e) => setF({ ...f, title: e.target.value })} required className="sm:col-span-2" />
        <Input label="BPM" type="number" min={20} max={300} value={String(f.bpm ?? "")} onChange={(e) => setF({ ...f, bpm: e.target.value })} />
        <Input label="Key (e.g. A minor)" value={String(f.musicalKey ?? "")} onChange={(e) => setF({ ...f, musicalKey: e.target.value })} />
        <Input label="Energy (0–1)" type="number" step={0.01} min={0} max={1} value={String(f.energy ?? "")} onChange={(e) => setF({ ...f, energy: e.target.value })} />
        <Select label="Genre" value={String(f.genreSlug ?? "")} onChange={(e) => setF({ ...f, genreSlug: e.target.value })}><option value="">—</option>{GENRES.map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}</Select>
        <Select label="License" value={String(f.license ?? "CC0")} onChange={(e) => setF({ ...f, license: e.target.value })}>{LICENSE_CODES.map((l) => <option key={l} value={l}>{LICENSES[l].label}</option>)}</Select>
        <Input label="Rights holder" value={String(f.licenseHolder ?? "")} onChange={(e) => setF({ ...f, licenseHolder: e.target.value })} required />
        <Input label="Attribution" value={String(f.attribution ?? "")} onChange={(e) => setF({ ...f, attribution: e.target.value })} className="sm:col-span-2" />
        <div className="flex flex-wrap gap-2 sm:col-span-2">{MOODS.map((m) => { const on = (f.moodSlugs as string[] | undefined)?.includes(m.slug); return <button type="button" key={m.slug} onClick={() => setF({ ...f, moodSlugs: on ? (f.moodSlugs as string[]).filter((x) => x !== m.slug) : [...((f.moodSlugs as string[]) ?? []), m.slug] })} className={cn("rounded-full px-3 py-1 text-xs", on ? "bg-accent text-accent-fg" : "bg-white/[0.06] text-muted")}>{m.name}</button>; })}</div>
        <Button type="submit" variant="primary" className="sm:col-span-2">Save</Button>
      </form>
    </Dialog>
  );
}

function UploadForm({ staff }: { staff: boolean }) {
  const { data: artists } = useApi<{ items: AdminArtist[] }>("admin/artists");
  const [artistId, setArtistId] = useState("");
  const { data: albums } = useApi<{ items: AdminAlbum[] }>(artistId ? `admin/albums?artist=${artistId}` : null);
  const [file, setFile] = useState<File | null>(null);
  const [m, setM] = useState({ title: "", albumId: "", trackNumber: 1, bpm: "", musicalKey: "", genreSlug: "", moodSlugs: [] as string[], explicit: false, license: "ORIGINAL_WORK", licenseHolder: "", licenseUrl: "", attribution: "", isrc: "", lyrics: "", rightsConfirmed: false });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!artistId && artists?.items[0]) setArtistId(artists.items[0].id); }, [artists, artistId]);
  if (artists && !artists.items.length) return <Empty title="No artist profile linked to your account">Ask an administrator to link your account to your artist profile.</Empty>;
  const submit = async () => {
    if (!file) return;
    setBusy(true);
    const form = new FormData();
    form.append("file", file);
    form.append("meta", JSON.stringify({
      ...m, artistId, albumId: m.albumId || null, bpm: m.bpm ? Number(m.bpm) : null, musicalKey: m.musicalKey || null, genreSlug: m.genreSlug || null,
      licenseUrl: m.licenseUrl || null, isrc: m.isrc || null, lyrics: m.lyrics || null, rightsConfirmed: m.rightsConfirmed || undefined,
    }));
    try {
      const r = await api<{ track: { id: string; durationMs: number } }>("admin/tracks", { form });
      toast.success(`Uploaded (${formatDuration(r.track.durationMs)}). It's a draft until reviewed.`);
      setFile(null);
      setM({ ...m, title: "", trackNumber: m.trackNumber + 1, rightsConfirmed: false });
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  return (
    <form className="hairline grid gap-4 rounded-3xl bg-card p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <label className={cn("flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line p-6 text-center text-sm sm:col-span-2", file && "border-accent")}>
        <Upload className="size-6 text-muted" />
        {file ? <span className="font-medium">{file.name} · {mb(file.size)}</span> : <span>Choose an audio file (MP3, WAV, FLAC, OGG, AAC/M4A)</span>}
        <span className="text-xs text-muted">Files are verified by content, not extension. Duration is read from the file.</span>
        <input type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !m.title) setM({ ...m, title: f.name.replace(/\.[^.]+$/, "") }); }} />
      </label>
      <Input label="Title" value={m.title} onChange={(e) => setM({ ...m, title: e.target.value })} required />
      <Select label="Artist" value={artistId} onChange={(e) => setArtistId(e.target.value)}>{artists?.items.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
      <Select label="Album (optional)" value={m.albumId} onChange={(e) => setM({ ...m, albumId: e.target.value })}><option value="">— Single / none —</option>{albums?.items.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</Select>
      <Input label="Track #" type="number" min={1} value={m.trackNumber} onChange={(e) => setM({ ...m, trackNumber: Number(e.target.value) })} />
      <Input label="BPM (optional)" type="number" min={20} max={300} value={m.bpm} onChange={(e) => setM({ ...m, bpm: e.target.value })} />
      <Input label="Key (optional, e.g. A minor)" value={m.musicalKey} onChange={(e) => setM({ ...m, musicalKey: e.target.value })} />
      <Select label="Genre" value={m.genreSlug} onChange={(e) => setM({ ...m, genreSlug: e.target.value })}><option value="">—</option>{GENRES.map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}</Select>
      <Input label="ISRC (optional)" value={m.isrc} onChange={(e) => setM({ ...m, isrc: e.target.value })} placeholder="USRC17607839" />
      <div className="flex flex-wrap gap-2 sm:col-span-2">{MOODS.map((x) => { const on = m.moodSlugs.includes(x.slug); return <button type="button" key={x.slug} onClick={() => setM({ ...m, moodSlugs: on ? m.moodSlugs.filter((s) => s !== x.slug) : [...m.moodSlugs, x.slug] })} className={cn("rounded-full px-3 py-1 text-xs", on ? "bg-accent text-accent-fg" : "bg-white/[0.06] text-muted")}>{x.name}</button>; })}</div>
      <div className="space-y-3 rounded-2xl bg-white/[0.03] p-4 sm:col-span-2">
        <p className="text-sm font-semibold">Licensing</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="License" value={m.license} onChange={(e) => setM({ ...m, license: e.target.value })}>{LICENSE_CODES.map((l) => <option key={l} value={l}>{LICENSES[l].label}</option>)}</Select>
          <Input label="Rights holder" value={m.licenseHolder} onChange={(e) => setM({ ...m, licenseHolder: e.target.value })} required />
          <Input label="License URL (optional)" type="url" value={m.licenseUrl} onChange={(e) => setM({ ...m, licenseUrl: e.target.value })} />
          <Input label="Attribution text" value={m.attribution} onChange={(e) => setM({ ...m, attribution: e.target.value })} />
        </div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-[var(--ofy-accent)]" checked={m.rightsConfirmed} onChange={(e) => setM({ ...m, rightsConfirmed: e.target.checked })} />I confirm I own this recording or am authorized to distribute it under the selected license. OpenFy does not assume commercial streaming rights.</label>
      </div>
      <Textarea label="Lyrics (optional)" value={m.lyrics} onChange={(e) => setM({ ...m, lyrics: e.target.value })} className="sm:col-span-2" />
      <Button type="submit" variant="primary" className="sm:col-span-2" loading={busy} disabled={!file || !m.rightsConfirmed || !artistId}>{staff ? "Upload as draft" : "Submit for review"}</Button>
    </form>
  );
}

function Review({ canPublish }: { canPublish: boolean }) {
  const { data, mutate } = useApi<{ items: { id: string; originalName: string; mime: string; size: number; status: string; createdAt: string; uploader: string; track: { id: string; title: string; license: string; licenseHolder: string; durationMs: number; artist: { name: string } } | null }[] }>("admin/uploads?status=PENDING");
  const playDTOs = usePlayer((s) => s.playDTOs);
  const decide = async (id: string, decision: "publish" | "reject") => {
    const note = decision === "reject" ? prompt("Reason for rejection (sent to the uploader):") ?? "" : "";
    try { await api(`admin/uploads/${id}`, { method: "PATCH", body: { decision, note } }); await mutate(); toast.success(decision === "publish" ? "Published" : "Rejected"); } catch (e) { toast.error(e); }
  };
  const preview = async (trackId: string) => { try { const { track } = await api<{ track: TrackDTO }>(`tracks/${trackId}`); playDTOs([track], 0, { type: "admin", label: "Review preview" }); } catch (e) { toast.error(e); } };
  if (!data) return <Skeleton className="h-48" />;
  if (!data.items.length) return <Empty icon={<Upload className="size-5" />} title="Nothing waiting for review" />;
  return (
    <div className="space-y-2">
      {data.items.map((u) => (
        <div key={u.id} className="hairline flex flex-wrap items-center gap-3 rounded-2xl bg-card p-3 text-sm">
          <div className="min-w-0 flex-1"><p className="font-medium">{u.track?.title ?? u.originalName} <span className="text-muted">· {u.track?.artist.name}</span></p><p className="text-xs text-muted">@{u.uploader} · {u.originalName} · {mb(u.size)} · {u.track?.license.replace(/_/g, " ")} ({u.track?.licenseHolder}) · {timeAgo(u.createdAt)}</p></div>
          {u.track && <Button size="sm" variant="ghost" onClick={() => void preview(u.track!.id)}>Preview</Button>}
          {canPublish && <Button size="sm" variant="primary" onClick={() => void decide(u.id, "publish")}>Publish</Button>}
          <Button size="sm" variant="danger" onClick={() => void decide(u.id, "reject")}>Reject</Button>
        </div>
      ))}
    </div>
  );
}

function Reports() {
  const [status, setStatus] = useState<"OPEN" | "RESOLVED" | "DISMISSED">("OPEN");
  const { data, mutate } = useApi<{ items: { id: string; targetType: string; targetId: string; targetLabel: string; reason: string; details: string; status: string; resolution: string | null; createdAt: string; reporter: string; resolvedBy: string | null }[] }>(`admin/reports?status=${status}`);
  const resolve = async (id: string, s: "RESOLVED" | "DISMISSED", takedown: boolean) => {
    const resolution = prompt("Resolution note (optional):") ?? "";
    try { await api(`admin/reports/${id}`, { method: "PATCH", body: { status: s, resolution, takedown } }); await mutate(); toast.success("Report updated"); } catch (e) { toast.error(e); }
  };
  const link = (t: string, id: string) => (t === "track" ? null : t === "playlist" ? `/playlist/${id}` : t === "artist" ? `/artist/${id}` : t === "album" ? `/album/${id}` : null);
  return (
    <div className="space-y-4">
      <Tabs<"OPEN" | "RESOLVED" | "DISMISSED"> value={status} onChange={setStatus} tabs={[{ id: "OPEN", label: "Open" }, { id: "RESOLVED", label: "Resolved" }, { id: "DISMISSED", label: "Dismissed" }]} />
      {!data ? <Skeleton className="h-48" /> : !data.items.length ? <Empty icon={<Flag className="size-5" />} title="No reports here" /> : data.items.map((r) => (
        <div key={r.id} className="hairline space-y-2 rounded-2xl bg-card p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2"><Badge tone={r.reason === "copyright" ? "danger" : "warn"}>{r.reason}</Badge><Badge>{r.targetType}</Badge>{link(r.targetType, r.targetId) ? <Link href={link(r.targetType, r.targetId)!} className="font-semibold hover:underline">{r.targetLabel}</Link> : <span className="font-semibold">{r.targetLabel}</span>}<span className="text-xs text-muted">reported by @{r.reporter} · {timeAgo(r.createdAt)}</span></div>
          {r.details && <p className="text-muted">{r.details}</p>}
          {r.resolution && <p className="text-xs text-muted">Resolution: {r.resolution} {r.resolvedBy && `(@${r.resolvedBy})`}</p>}
          {r.status === "OPEN" && <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="danger" onClick={() => void resolve(r.id, "RESOLVED", true)}>{r.targetType === "track" ? "Take down track" : r.targetType === "playlist" ? "Make playlist private" : r.targetType === "user" ? "Suspend user" : "Resolve with action"}</Button>
            <Button size="sm" variant="outline" onClick={() => void resolve(r.id, "RESOLVED", false)}>Resolve (no action)</Button>
            <Button size="sm" variant="ghost" onClick={() => void resolve(r.id, "DISMISSED", false)}>Dismiss</Button>
          </div>}
        </div>
      ))}
    </div>
  );
}

function Logs() {
  const { data } = useApi<{ errors: { id: string; level: string; message: string; route: string; context: { stack?: string }; createdAt: string }[]; audit: { id: string; action: string; target: string; actor: string; meta: unknown; createdAt: string }[] }>("admin/logs", { refreshInterval: 30_000 });
  if (!data) return <Skeleton className="h-64" />;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <div className="hairline rounded-3xl bg-card p-4">
        <h3 className="mb-3 text-sm font-semibold">Error log</h3>
        {!data.errors.length ? <p className="text-sm text-muted">No errors recorded. 🎉</p> : data.errors.map((e) => (
          <details key={e.id} className="border-b border-line py-2 text-sm"><summary className="cursor-pointer"><Badge tone="danger">{e.level}</Badge> <code className="text-xs">{e.route}</code> {e.message} <span className="text-xs text-muted">· {timeAgo(e.createdAt)}</span></summary><pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-xs text-muted">{e.context.stack}</pre></details>
        ))}
      </div>
      <div className="hairline rounded-3xl bg-card p-4">
        <h3 className="mb-3 text-sm font-semibold">Audit trail</h3>
        {data.audit.map((a) => <p key={a.id} className="border-b border-line py-2 text-xs"><span className="font-semibold">@{a.actor}</span> <code className="text-accent">{a.action}</code> <span className="text-muted">{a.target} · {timeAgo(a.createdAt)}</span></p>)}
      </div>
    </div>
  );
}

function StorageView() {
  const { data } = useApi<{ driver: string; buckets: { name: string; objects: number; bytes: number }[]; byFormat: { mime: string; tracks: number; bytes: number }[]; byLicense: { license: string; tracks: number }[] }>("admin/storage");
  if (!data) return <Skeleton className="h-48" />;
  const total = data.buckets.reduce((s, b) => s + b.bytes, 0);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Driver: <Badge tone="accent">{data.driver}</Badge> · total {mb(total)}</p>
      <div className="grid gap-3 md:grid-cols-3">{data.buckets.map((b) => <Stat key={b.name} icon={<HardDrive className="size-3.5" />} label={`${b.name} (${b.objects} objects)`} value={mb(b.bytes)} />)}</div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="hairline rounded-3xl bg-card p-4"><h3 className="mb-2 text-sm font-semibold">By format</h3>{data.byFormat.map((f) => <p key={f.mime} className="flex justify-between py-1 text-sm"><span>{f.mime}</span><span className="text-muted">{f.tracks} tracks · {mb(f.bytes)}</span></p>)}</div>
        <div className="hairline rounded-3xl bg-card p-4"><h3 className="mb-2 text-sm font-semibold">Licensing breakdown</h3>{data.byLicense.map((l) => <p key={l.license} className="flex justify-between py-1 text-sm"><span>{LICENSES[l.license as keyof typeof LICENSES]?.label ?? l.license}</span><span className="text-muted">{l.tracks} tracks</span></p>)}</div>
      </div>
    </div>
  );
}

export default function AdminPage() {
  const { me, loading } = useMe();
  const perms = new Set(me?.permissions ?? []);
  const allTabs: { id: Tab; label: string; icon: ReactNode; show: boolean }[] = [
    { id: "overview", label: "Overview", icon: <Activity className="size-4" />, show: perms.has("system:read") },
    { id: "users", label: "Users", icon: <Users className="size-4" />, show: perms.has("users:read") },
    { id: "catalog", label: "Catalog", icon: <Library className="size-4" />, show: perms.has("catalog:write") || perms.has("uploads:review") },
    { id: "upload", label: "Upload", icon: <Upload className="size-4" />, show: perms.has("uploads:create") || perms.has("catalog:write") },
    { id: "review", label: "Review queue", icon: <FileAudio className="size-4" />, show: perms.has("uploads:review") },
    { id: "reports", label: "Reports", icon: <Flag className="size-4" />, show: perms.has("reports:review") },
    { id: "logs", label: "Logs", icon: <ScrollText className="size-4" />, show: perms.has("logs:read") },
    { id: "storage", label: "Storage", icon: <Database className="size-4" />, show: perms.has("system:read") },
  ];
  const tabs = allTabs.filter((t) => t.show);
  const [tab, setTab] = useState<Tab | null>(null);
  const active = tab ?? tabs[0]?.id ?? null;
  if (loading) return <Skeleton className="mt-6 h-96" />;
  if (!me || !tabs.length) return <div className="pt-6"><Empty icon={<Shield className="size-5" />} title="Staff only">You don&apos;t have access to the admin area.</Empty></div>;
  return (
    <div className="space-y-6 pt-2">
      <PageHeader eyebrow={perms.has("admin:access") ? `${me.role.toLowerCase()} console` : "Artist studio"} title={perms.has("admin:access") ? "Admin" : "Studio"} />
      <Tabs<Tab> value={active!} onChange={setTab} tabs={tabs.map((t) => ({ id: t.id, label: t.label }))} />
      {active === "overview" && <Overview />}
      {active === "users" && <UsersAdmin canRoles={perms.has("users:roles")} />}
      {active === "catalog" && <Catalog canWrite={perms.has("catalog:write")} canPublish={perms.has("catalog:publish")} />}
      {active === "upload" && <UploadForm staff={perms.has("catalog:write")} />}
      {active === "review" && <Review canPublish={perms.has("catalog:publish")} />}
      {active === "reports" && <Reports />}
      {active === "logs" && <Logs />}
      {active === "storage" && <StorageView />}
    </div>
  );
}
