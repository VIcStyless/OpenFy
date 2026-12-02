"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// AI DJ: themed listening sessions and genre suggestions from OpenFy's own engine (the Vibe
// matcher and your DNA) — no external AI service. Each session says how its songs were chosen.
import { GENRES, SCENES, type TrackDTO, type WorldTrackDTO } from "@openfy/shared";
import { Disc3, Headphones, Loader2, Sparkles, Wand2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Empty, Skeleton, cn } from "@/components/ui";
import { WorldTrackList } from "@/components/world";
import { api, tzOffset, useApi } from "@/lib/api";
import { fromDTO, fromWorld, usePlayer } from "@/lib/player";
import { useSources } from "@/lib/sources";
import { toast } from "@/lib/toast";

const SESSIONS = [
  { id: "morning", name: "Morning lift", q: "upbeat happy morning pop", tone: "from-amber-400/40", line: "Bright, positive songs to start the day." },
  { id: "focus", name: "Deep focus", q: "calm instrumental focus lofi study", tone: "from-sky-400/40", line: "Steady, mostly instrumental tracks that stay out of the way." },
  { id: "workout", name: "Workout", q: "energetic workout gym edm hip hop", tone: "from-rose-500/40", line: "High energy and strong beats to keep you moving." },
  { id: "night", name: "Late-night chill", q: "chill night slow r&b", tone: "from-indigo-500/40", line: "Slow, warm songs for after dark." },
  { id: "party", name: "Party starter", q: "party dance reggaeton house", tone: "from-fuchsia-500/40", line: "Dance floor songs: reggaeton, house and pop." },
  { id: "rain", name: "Rainy day", q: "sad rainy acoustic", tone: "from-teal-400/40", line: "Quiet, acoustic and a little melancholic." },
] as const;

interface VibeResult { vibe: { matched: string[]; title: string }; tracks: TrackDTO[]; world: WorldTrackDTO[] }

/** Genres next to each other in sound: where to go after the ones you play most. */
const NEXT_DOOR: Record<string, string[]> = {
  pop: ["latin", "r-and-b-soul", "k-pop-and-asia", "house"], electronic: ["techno", "house", "drum-and-bass", "experimental"],
  "hip-hop": ["trap", "phonk", "lo-fi", "brazilian-funk"], latin: ["reggaeton", "brazilian-funk", "pop"], rock: ["alternative", "metal", "experimental"],
  "r-and-b": ["hip-hop", "lo-fi", "funk"], jazz: ["lo-fi", "funk", "experimental"], classical: ["experimental", "lo-fi"], ambient: ["lo-fi", "experimental", "techno"],
};

function GenreSuggestions() {
  const { data } = useApi<{ profile: { totalListens: number; genres: { key: string; weight: number }[] } }>(`recommendations/dna?tz=${tzOffset()}`);
  if (!data) return <Skeleton className="h-28" />;
  const mine = data.profile.genres.slice(0, 3).map((g) => g.key.replace(/^world:/, "").toLowerCase());
  const keys = new Set<string>();
  for (const g of mine) for (const [k, next] of Object.entries(NEXT_DOOR)) if (g.includes(k)) next.forEach((n) => keys.add(n));
  const played = new Set(mine);
  const picks = [...keys].filter((k) => !played.has(k)).slice(0, 6);
  if (!data.profile.totalListens || !picks.length) return null;
  const sceneOf = (slug: string) => SCENES.find((s) => s.slug === slug);
  return (
    <div className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Wand2 className="size-4 text-accent" />Genres to try next</h3>
      <p className="text-xs text-muted">You play a lot of {mine.slice(0, 2).map((g) => GENRES.find((x) => x.slug === g)?.name ?? g).join(" and ")}; these sit right next door.</p>
      <div className="flex flex-wrap gap-2">
        {picks.map((p) => {
          const scene = sceneOf(p);
          return <Link key={p} href={scene ? `/discover/${p}` : `/world/genre/${p}`} className="rounded-full bg-white/[0.06] px-4 py-2 text-sm font-semibold transition hover:bg-white/[0.12]">{scene?.name ?? p.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}</Link>;
        })}
      </div>
    </div>
  );
}

export function DjSection() {
  const src = useSources();
  const playTracks = usePlayer((s) => s.playTracks);
  const [active, setActive] = useState<(typeof SESSIONS)[number] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<VibeResult | null>(null);
  const start = async (s: (typeof SESSIONS)[number]) => {
    setBusy(s.id);
    try {
      const r = await api<VibeResult>(`recommendations/vibe?q=${encodeURIComponent(s.q)}&${src.param}`);
      setActive(s);
      setResult(r);
      const list = r.world.length ? r.world.map(fromWorld) : r.tracks.map(fromDTO);
      if (!list.length) { toast.info("Nothing fits this session yet — try another."); return; }
      playTracks(list, 0, { type: "dj", id: s.id, label: `AI DJ · ${s.name}`, href: "/ai" });
    } catch (e) { toast.error(e); } finally { setBusy(null); }
  };
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {SESSIONS.map((s) => (
          <button key={s.id} onClick={() => void start(s)} disabled={!!busy} className={cn("hairline group relative overflow-hidden rounded-2xl bg-gradient-to-br to-card p-4 text-left transition hover:-translate-y-0.5 disabled:opacity-70", s.tone, active?.id === s.id && "ring-2 ring-accent")}>
            <span className="flex items-center gap-2 font-semibold">{busy === s.id ? <Loader2 className="size-4 animate-spin" /> : <Headphones className="size-4" />}{s.name}</span>
            <span className="mt-1 block text-xs text-muted">{s.line}</span>
            <Disc3 aria-hidden className="absolute -bottom-5 -right-5 size-20 text-white/[0.06] transition duration-700 group-hover:rotate-180" />
          </button>
        ))}
      </div>
      {active && result && (
        <div className="space-y-4">
          <div className="hairline rounded-2xl bg-card p-4">
            <p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-accent" />Now spinning: {active.name}</p>
            <p className="mt-1 text-sm text-muted">
              {active.line} I read “{active.q}” as{" "}
              {result.vibe.matched.length ? result.vibe.matched.map((m) => <Badge key={m} tone="accent" className="mx-0.5">{m}</Badge>) : "plain keywords"}
              , looked for those on {src.label} and ranked the songs by how well they fit, with at most two per artist. Skip freely — nothing is assumed about songs you haven&apos;t played.
            </p>
          </div>
          {result.world.length ? <WorldTrackList tracks={result.world} numbered showGenre context={{ type: "dj", id: active.id, label: `AI DJ · ${active.name}`, href: "/ai" }} /> : <Empty title="Nothing fits this session yet" />}
        </div>
      )}
      <GenreSuggestions />
    </div>
  );
}
