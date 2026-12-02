"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// AI Music: OpenFy DNA, Discover, "Describe a vibe" and OpenFy Mix. All algorithms run on the
// OpenFy server (see packages/shared/src/algorithms) — no third-party AI service is involved.
import { DjSection } from "@/components/dj";
import { GENRES, MOODS, type PlaylistDTO, type TrackDTO, type WorldTrackDTO } from "@openfy/shared";
import { Dna, Sparkles, Shuffle, Wand2, Waves } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Radar, ShareBars } from "@/components/charts";
import { ForYouList, SaveAsPlaylist } from "@/components/for-you";
import { PlayFab, TrackList } from "@/components/music";
import { Badge, Button, Cover, Empty, PageHeader, Section, Select, Skeleton, Tabs } from "@/components/ui";
import { PlayAll, WorldTrackList } from "@/components/world";
import { api, tzOffset, useApi } from "@/lib/api";
import { usePlayer } from "@/lib/player";
import { useMe, useRequireAuth } from "@/lib/session";
import { useSources } from "@/lib/sources";
import { toast } from "@/lib/toast";

interface DnaResp { profile: { totalListens: number; confidence: number; genres: { key: string; weight: number }[]; moods: { key: string; weight: number }[]; energy: number; valence: number; danceability: number; acousticness: number; tempo: number; avgBpm: number | null; diversity: number; discovery: number; peakHour: number | null; archetype: { name: string; description: string }; traits: string[] }; topArtists: { id: string; name: string; href: string | null; imageUrl: string; weight: number }[] }
const gName = (s: string) => GENRES.find((g) => g.slug === s)?.name ?? s;
const mName = (s: string) => MOODS.find((g) => g.slug === s)?.name ?? s;

function DnaSection() {
  const { data } = useApi<DnaResp>(`recommendations/dna?tz=${tzOffset()}`);
  if (!data) return <Skeleton className="h-80" />;
  const p = data.profile;
  if (!p.totalListens) return <Empty icon={<Dna className="size-5" />} title="Your DNA is still forming">Listen to a few songs and come back — your taste profile updates as you play.</Empty>;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="hairline relative overflow-hidden rounded-3xl bg-gradient-to-br from-accent/25 via-card to-card p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Your archetype</p>
        <h3 className="mt-1 text-3xl font-black">{p.archetype.name}</h3>
        <p className="mt-1 text-sm text-muted">{p.archetype.description}</p>
        <div className="mt-3 flex flex-wrap gap-1.5">{p.traits.map((t) => <Badge key={t} tone="accent">{t}</Badge>)}</div>
        <Radar caption="Sound profile" data={[
          { label: "Energy", value: p.energy }, { label: "Positivity", value: p.valence }, { label: "Dance", value: p.danceability },
          { label: "Acoustic", value: p.acousticness }, { label: "Tempo", value: p.tempo, display: p.avgBpm ? `${p.avgBpm} BPM avg` : undefined },
        ]} />
        <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
          <div><dt className="text-[11px] text-muted">Diversity</dt><dd className="text-lg font-bold">{Math.round(p.diversity * 100)}%</dd></div>
          <div><dt className="text-[11px] text-muted">Discovery</dt><dd className="text-lg font-bold">{Math.round(p.discovery * 100)}%</dd></div>
          <div><dt className="text-[11px] text-muted">Peak hour</dt><dd className="text-lg font-bold">{p.peakHour != null ? `${p.peakHour}:00` : "—"}</dd></div>
        </dl>
        <p className="mt-3 text-[11px] text-muted">Based on {p.totalListens} listens · confidence {Math.round(p.confidence * 100)}%</p>
      </div>
      <div className="space-y-6">
        <div className="hairline rounded-3xl bg-card p-6"><h4 className="mb-4 text-sm font-semibold">Genre DNA</h4><ShareBars caption="Genre share" data={p.genres.slice(0, 6).map((g) => ({ label: gName(g.key), value: g.weight, display: `${Math.round(g.weight * 100)}%` }))} /></div>
        <div className="hairline rounded-3xl bg-card p-6"><h4 className="mb-4 text-sm font-semibold">Mood DNA</h4><ShareBars caption="Mood share" data={p.moods.slice(0, 5).map((g) => ({ label: mName(g.key), value: g.weight, display: `${Math.round(g.weight * 100)}%` }))} /></div>
        <div className="flex flex-wrap gap-3">{data.topArtists.map((a) => {
          const chip = <><Cover src={a.imageUrl} alt="" className="size-7" rounded="rounded-full" />{a.name}</>;
          return a.href
            ? <Link key={a.id} href={a.href} className="flex items-center gap-2 rounded-full bg-white/[0.06] py-1 pl-1 pr-3 text-sm hover:bg-white/10">{chip}</Link>
            : <span key={a.id} className="flex items-center gap-2 rounded-full bg-white/[0.06] py-1 pl-1 pr-3 text-sm">{chip}</span>;
        })}</div>
      </div>
    </div>
  );
}

function DiscoverSection() {
  const [region, setRegion] = useState<string | null>(null);
  useEffect(() => {
    try { setRegion(new Intl.Locale(navigator.language).maximize().region ?? "US"); } catch { setRegion("US"); }
  }, []);
  return (
    <div className="space-y-10">
      {region && <ForYouList region={region} />}
      <CatalogDiscover />
    </div>
  );
}

function CatalogDiscover() {
  const { data, mutate, isValidating } = useApi<{ items: { track: TrackDTO; score: number; reasons: string[] }[] }>("recommendations/discover?limit=20");
  const playDTOs = usePlayer((s) => s.playDTOs);
  if (!data) return <Skeleton className="h-80" />;
  if (!data.items.length) return null;
  const tracks = data.items.map((i) => i.track);
  const reasons = new Map(data.items.map((i) => [i.track.id, i.reasons]));
  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold">From the OpenFy catalog</h3>
      <div className="flex gap-2"><PlayFab onClick={() => playDTOs(tracks, 0, { type: "discover", label: "OpenFy Discover", href: "/ai" })} /><Button variant="outline" icon={<Shuffle className="size-4" />} loading={isValidating} onClick={() => void mutate()}>Refresh</Button></div>
      <TrackList tracks={tracks} context={{ type: "discover", label: "OpenFy Discover", href: "/ai" }} extraMeta={(t) => reasons.get(t.id)?.[0] ? <span className="hidden text-accent/90 sm:inline">· {reasons.get(t.id)![0]}</span> : null} />
    </div>
  );
}

function VibeSection() {
  const [q, setQ] = useState("");
  const [result, setResult] = useState<{ vibe: { matched: string[]; title: string }; tracks: TrackDTO[]; world: WorldTrackDTO[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const guard = useRequireAuth();
  const playDTOs = usePlayer((s) => s.playDTOs);
  const src = useSources();
  const run = async (text = q) => {
    setBusy(true);
    try { setResult(await api(`recommendations/vibe?q=${encodeURIComponent(text)}&${src.param}`)); } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const save = guard(async () => {
    if (!result) return;
    try { const r = await api<{ playlist: PlaylistDTO }>("playlists", { body: { title: result.vibe.title, description: `Generated from: “${q}”`, trackIds: result.tracks.map((t) => t.id) } }); router.push(`/playlist/${r.playlist.id}`); } catch (e) { toast.error(e); }
  });
  const examples = ["late night drive", "focus music for coding", "música tranquila para estudiar", "sunny upbeat morning", "gym 170 bpm", "dreamy ambient for sleep"];
  return (
    <div className="space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); void run(); }} className="flex flex-col gap-2 sm:flex-row">
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} placeholder="Describe a moment, a mood, a tempo…" aria-label="Describe a vibe" className="h-12 flex-1 rounded-2xl bg-white/[0.06] px-4 text-sm outline-none ring-1 ring-line focus:ring-accent" />
        <Button type="submit" variant="primary" size="lg" icon={<Wand2 className="size-4" />} loading={busy} disabled={!q.trim()}>Generate</Button>
      </form>
      <div className="flex flex-wrap gap-2">{examples.map((e) => <button key={e} onClick={() => { setQ(e); void run(e); }} className="rounded-full bg-white/[0.06] px-3 py-1.5 text-xs text-muted hover:bg-white/10 hover:text-fg">{e}</button>)}</div>
      {result && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-bold">{result.vibe.title}</h3>
            {result.vibe.matched.length ? result.vibe.matched.map((m) => <Badge key={m} tone="accent">{m}</Badge>) : <Badge>Matched by words</Badge>}
          </div>
          {result.world.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <PlayAll tracks={result.world} context={{ type: "vibe", id: q, label: result.vibe.title, href: "/ai" }} />
                <SaveAsPlaylist title={result.vibe.title} description={`Generated from: “${q}”`} tracks={result.world} />
                <span className="text-xs text-muted">{src.label}</span>
              </div>
              <WorldTrackList tracks={result.world} context={{ type: "vibe", id: q, label: result.vibe.title, href: "/ai" }} numbered showGenre />
            </div>
          )}
          {result.tracks.length > 0 && <h4 className="pt-2 text-sm font-semibold text-muted">From the OpenFy catalog</h4>}
          {result.tracks.length ? (
            <>
              <div className="flex gap-2"><PlayFab onClick={() => playDTOs(result.tracks, 0, { type: "vibe", label: result.vibe.title, href: "/ai" })} /><Button variant="outline" onClick={save}>Save as playlist</Button></div>
              <TrackList tracks={result.tracks} context={{ type: "vibe", label: result.vibe.title, href: "/ai" }} compact />
            </>
          ) : !result.world.length && <Empty title="Nothing fits that vibe yet">Try different words — moods, genres, activities or a BPM.</Empty>}
        </div>
      )}
    </div>
  );
}

function MixSection() {
  const { data: lib } = useApi<{ playlists: PlaylistDTO[] }>("library");
  const [pid, setPid] = useState("");
  const [curve, setCurve] = useState<"wave" | "rise" | "steady" | "cooldown">("wave");
  const [res, setRes] = useState<{ tracks: TrackDTO[]; transitions: { from: string; to: string; score: number; key: number; bpm: number }[]; averageScore: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const playDTOs = usePlayer((s) => s.playDTOs);
  const run = async () => {
    setBusy(true);
    try {
      const { playlist } = await api<{ playlist: PlaylistDTO }>(`playlists/${pid}`);
      const ids = (playlist.tracks ?? []).map((t) => t.id);
      if (ids.length < 2) { toast.info("Pick a playlist with at least 2 tracks"); return; }
      setRes(await api("recommendations/mix", { body: { trackIds: [...new Set(ids)].slice(0, 200), curve } }));
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const save = async () => {
    if (!res) return;
    const src = lib?.playlists.find((p) => p.id === pid);
    try { const r = await api<{ playlist: PlaylistDTO }>("playlists", { body: { title: `${src?.title ?? "Playlist"} — OpenFy Mix`, description: `Harmonic mix (${curve} energy curve).`, trackIds: res.tracks.map((t) => t.id) } }); router.push(`/playlist/${r.playlist.id}`); } catch (e) { toast.error(e); }
  };
  const trans = new Map(res?.transitions.map((t) => [t.to, t]) ?? []);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Reorders a playlist for smooth transitions using harmonic compatibility (Camelot wheel), tempo (incl. half/double-time) and an energy curve.</p>
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
        <Select label="Playlist" value={pid} onChange={(e) => setPid(e.target.value)}>
          <option value="">Choose a playlist…</option>
          {lib?.playlists.filter((p) => p.trackCount > 1).map((p) => <option key={p.id} value={p.id}>{p.title} ({p.trackCount})</option>)}
        </Select>
        <Select label="Energy curve" value={curve} onChange={(e) => setCurve(e.target.value as typeof curve)}>
          <option value="wave">Build → peak → land</option><option value="rise">Rising</option><option value="steady">Steady</option><option value="cooldown">Cool down</option>
        </Select>
        <Button variant="primary" size="lg" icon={<Waves className="size-4" />} disabled={!pid} loading={busy} onClick={() => void run()}>Mix it</Button>
      </div>
      {res && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone="accent">Average transition score {Math.round(res.averageScore * 100)}%</Badge>
            <PlayFab onClick={() => playDTOs(res.tracks, 0, { type: "mix", label: "OpenFy Mix", href: "/ai" })} />
            <Button variant="outline" onClick={() => void save()}>Save as new playlist</Button>
          </div>
          <TrackList tracks={res.tracks} context={{ type: "mix", label: "OpenFy Mix", href: "/ai" }} showAlbum={false} compact extraMeta={(t) => {
            const tr = trans.get(t.id);
            return <span className="hidden sm:inline">· {t.bpm ? `${Math.round(t.bpm)} BPM` : "? BPM"} · {t.camelotKey ?? "?"}{tr && <span className={tr.score > 0.75 ? "text-success" : tr.score > 0.5 ? "text-muted" : "text-danger"}> · {Math.round(tr.score * 100)}% blend</span>}</span>;
          }} />
        </div>
      )}
    </div>
  );
}

type Tab = "dna" | "dj" | "discover" | "vibe" | "mix";
export default function AiPage() {
  const { me, loading } = useMe();
  const [tab, setTab] = useState<Tab>("dna");
  if (!loading && !me) return <div className="pt-6"><Empty icon={<Sparkles className="size-5" />} title="AI Music needs your listening history" action={<Link href="/login?next=/ai" className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-semibold text-bg">Sign in</Link>}>DNA, Discover and Mix are personal. Sign in to unlock them.</Empty></div>;
  return (
    <div className="space-y-6 pt-2">
      <PageHeader eyebrow="Intelligent discovery" title="AI DJ & Music">Transparent, on-server algorithms built on your listening — no third-party AI, no data leaving OpenFy.</PageHeader>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: "dna", label: "OpenFy DNA" }, { id: "dj", label: "AI DJ" }, { id: "discover", label: "Discover" }, { id: "vibe", label: "Describe a vibe" }, { id: "mix", label: "OpenFy Mix" }]} />
      <Section title={tab === "dna" ? "Your Musical DNA" : tab === "dj" ? "Pick a session" : tab === "discover" ? "Picked for you" : tab === "vibe" ? "Turn words into a playlist" : "Harmonic mixing"}>
        {tab === "dna" ? <DnaSection /> : tab === "dj" ? <DjSection /> : tab === "discover" ? <DiscoverSection /> : tab === "vibe" ? <VibeSection /> : <MixSection />}
      </Section>
      <p className="text-xs text-muted">Want rules instead? Create a <Link href="/playlists" className="text-accent hover:underline">smart playlist</Link>.</p>
    </div>
  );
}
