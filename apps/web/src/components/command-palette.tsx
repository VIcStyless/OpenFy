"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Command palette (Ctrl/⌘ + K): go anywhere, open your playlists, search, and control the player
// from the keyboard. Everything listed is a real action or page — nothing is fetched to fill it
// except your own playlists, which the sidebar has already loaded.
import { normalizeSearch, SCENES, YOUTUBE_GENRES, type PlaylistDTO } from "@openfy/shared";
import {
  BarChart3, Cloud, Compass, CornerDownLeft, Disc3, Flame, Gift, Globe2, Heart, HardDrive, Home, Library, ListMusic, Mic2, MoonStar, Music2, Pause,
  Play, Radio, Repeat, Search, Settings, Shuffle, SkipBack, SkipForward, Sparkles, Users, Volume2, VolumeX, type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApi } from "@/lib/api";
import { playPlaylist } from "@/lib/actions";
import { currentTrack, usePlayer } from "@/lib/player";
import { useMe } from "@/lib/session";
import { useLikes } from "@/lib/stores";
import { radioSeedFor } from "@/lib/radio";
import { useProviders } from "@/lib/providers";
import { cn } from "./ui";

interface Command { id: string; group: string; label: string; hint?: string; keywords?: string; icon: LucideIcon; run: () => void }

/** 0 = no match; higher is better. Every word of the query must appear (as a word start, ideally). */
function score(query: string, c: Command): number {
  const words = normalizeSearch(query).split(" ").filter(Boolean);
  if (!words.length) return 1;
  const label = normalizeSearch(c.label);
  const hay = ` ${label} ${normalizeSearch(c.keywords ?? "")} ${normalizeSearch(c.group)} `;
  let s = 0;
  for (const w of words) {
    if (hay.includes(` ${w}`)) s += 2;
    else if (hay.includes(w)) s += 1;
    else return 0;
  }
  if (label.startsWith(normalizeSearch(query))) s += 3;
  return s;
}

const RECENT_KEY = "openfy:recent-searches";
const readRecent = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 5) : []; } catch { return []; }
};

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { me } = useMe();
  const { soundcloud } = useProviders();
  const { data: playlists } = useApi<{ items: PlaylistDTO[] }>(open && me ? "playlists" : null);
  const track = usePlayer(currentTrack);

  // Ctrl/⌘ + K anywhere (even while typing), Escape closes. The query is cleared in the same update
  // that opens the palette, so a keystroke right after opening never lands in the previous text.
  const openRef = useRef(false);
  useEffect(() => { openRef.current = open; }, [open]);
  useEffect(() => {
    const show = () => { setQ(""); setActive(0); setOpen(true); };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (openRef.current) setOpen(false); else show();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("openfy:command-palette", show);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("openfy:command-palette", show); };
  }, []);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    return () => prev?.focus?.();
  }, [open]);

  const commands = useMemo<Command[]>(() => {
    if (!open) return [];
    const go = (href: string) => () => router.push(href);
    const p = () => usePlayer.getState();
    const out: Command[] = [];
    if (track) {
      const playing = p().status === "playing";
      out.push(
        { id: "toggle", group: "Player", label: playing ? "Pause" : "Play", keywords: "resume stop", icon: playing ? Pause : Play, run: () => p().toggle() },
        { id: "next", group: "Player", label: "Next song", keywords: "skip forward", icon: SkipForward, run: () => p().next() },
        { id: "prev", group: "Player", label: "Previous song", keywords: "back", icon: SkipBack, run: () => p().previous() },
        { id: "shuffle", group: "Player", label: p().shuffle ? "Turn shuffle off" : "Turn shuffle on", keywords: "random", icon: Shuffle, run: () => p().toggleShuffle() },
        { id: "repeat", group: "Player", label: `Repeat: ${p().repeat === "off" ? "turn on" : p().repeat === "all" ? "repeat this song" : "turn off"}`, keywords: "loop", icon: Repeat, run: () => p().cycleRepeat() },
        { id: "mute", group: "Player", label: p().muted ? "Unmute" : "Mute", keywords: "volume sound", icon: p().muted ? Volume2 : VolumeX, run: () => p().toggleMute() },
        { id: "np", group: "Player", label: "Open Now Playing", hint: track.title, keywords: "full screen player", icon: Disc3, run: go("/now-playing") },
        { id: "queue", group: "Player", label: "Show the queue", keywords: "up next", icon: ListMusic, run: () => p().setPanel("queue") },
        { id: "lyrics", group: "Player", label: "Show lyrics", keywords: "words karaoke", icon: Mic2, run: () => p().setPanel("lyrics") },
        { id: "sleep", group: "Player", label: "Sleep timer: 30 minutes", keywords: "night stop", icon: MoonStar, run: () => p().setSleep(30) },
      );
      const seed = radioSeedFor(track, soundcloud.search);
      if (seed) out.push({ id: "radio", group: "Player", label: "Start radio from this song", hint: track.title, keywords: "station similar", icon: Radio, run: () => void p().startRadio(seed) });
      if (track.source === "catalog" && me) out.push({ id: "like", group: "Player", label: "Like this song", hint: track.title, keywords: "favourite heart", icon: Heart, run: () => void useLikes.getState().toggle(track.id, false) });
    }
    const pages: [string, string, LucideIcon, string?][] = [
      ["/", "Home", Home], ["/search", "Search", Search], ["/discover", "Discover", Flame, "underground scenes"], ["/world", "World catalog", Globe2, "charts youtube music"],
      ["/soundcloud", "SoundCloud", Cloud], ["/library", "Your library", Library, "liked saved history"], ["/playlists", "Playlists", ListMusic], ["/local", "Local files", HardDrive, "my files device"],
      ["/stats", "Statistics", BarChart3, "timeline listening"], ["/wrapped", "Wrapped", Gift, "recap"], ["/ai", "AI DJ", Sparkles, "dna vibe mix"], ["/radio", "Radio", Radio],
      ["/community", "Rooms & community", Users, "listen together"], ["/explore", "OpenFy catalog", Compass], ["/settings", "Settings", Settings, "preferences theme sources account"],
    ];
    for (const [href, label, icon, keywords] of pages) out.push({ id: `go:${href}`, group: "Go to", label, keywords, icon, run: go(href) });
    for (const s of SCENES) out.push({ id: `scene:${s.slug}`, group: "Scenes", label: s.name, hint: "Discover", keywords: `scene underground ${s.blurb}`, icon: Flame, run: go(`/discover/${s.slug}`) });
    for (const g of YOUTUBE_GENRES) out.push({ id: `genre:${g.slug}`, group: "Genres", label: g.name, hint: "YouTube Music", keywords: "genre", icon: Music2, run: go(`/world/genre/${g.slug}`) });
    for (const pl of playlists?.items ?? []) out.push({ id: `pl:${pl.id}`, group: "Your playlists", label: pl.title, hint: `${pl.trackCount} songs`, keywords: `playlist ${pl.folder ?? ""}`, icon: ListMusic, run: () => router.push(`/playlist/${pl.id}`) });
    return out;
  }, [open, track, router, me, soundcloud.search, playlists]);

  const results = useMemo(() => {
    const query = q.trim();
    const scored = commands.map((c) => ({ c, s: score(query, c) })).filter((x) => x.s > 0);
    // Without a query: player controls, pages and your playlists (scenes and genres appear as you type).
    const shown = query ? scored.sort((a, b) => b.s - a.s).slice(0, 30) : scored.filter((x) => x.c.group !== "Scenes" && x.c.group !== "Genres");
    const items = shown.map((x) => x.c);
    if (query.length >= 2) {
      items.push({ id: "search", group: "Search", label: `Search for “${query.slice(0, 60)}”`, icon: Search, run: () => router.push(`/search?q=${encodeURIComponent(query)}`) });
      const pl = (playlists?.items ?? []).find((p) => normalizeSearch(p.title) === normalizeSearch(query));
      if (pl) items.unshift({ id: `play:${pl.id}`, group: "Your playlists", label: `Play “${pl.title}”`, icon: Play, run: () => void playPlaylist(pl.id, pl.title) });
    } else {
      for (const r of readRecent()) items.push({ id: `recent:${r}`, group: "Recent searches", label: r, icon: Search, run: () => router.push(`/search?q=${encodeURIComponent(r)}`) });
    }
    return items;
  }, [commands, q, router, playlists]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const run = (c: Command | undefined) => {
    if (!c) return;
    setOpen(false);
    c.run();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); run(results[active]); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
  };

  let lastGroup = "";
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[90] flex items-start justify-center bg-black/60 p-4 pt-[12vh] backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <motion.div role="dialog" aria-modal="true" aria-label="Command palette" initial={{ y: -12, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: -8, opacity: 0 }} transition={{ type: "spring", bounce: 0.15, duration: 0.3 }}
            className="hairline w-full max-w-xl overflow-hidden rounded-2xl bg-elevated shadow-2xl shadow-black/60">
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search className="size-4 shrink-0 text-muted" aria-hidden />
              <input ref={input} autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown} placeholder="Go to, play, search…" aria-label="Command" role="combobox" aria-expanded aria-controls="command-list" aria-activedescendant={results[active] ? `cmd-${active}` : undefined}
                className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted focus-visible:outline-none" />
              <kbd className="hidden rounded border border-line px-1.5 text-[10px] text-muted sm:inline">Esc</kbd>
            </div>
            <div ref={list} id="command-list" role="listbox" aria-label="Commands" className="max-h-[55vh] overflow-y-auto p-2">
              {!results.length && <p className="px-3 py-8 text-center text-sm text-muted">Nothing matches “{q}”.</p>}
              {results.map((c, i) => {
                const header = c.group !== lastGroup ? c.group : null;
                lastGroup = c.group;
                const Icon = c.icon;
                return (
                  <div key={c.id}>
                    {header && <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted first:pt-1" aria-hidden>{header}</p>}
                    <div id={`cmd-${i}`} data-index={i} role="option" aria-selected={i === active} onMouseMove={() => setActive(i)} onClick={() => run(c)}
                      className={cn("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm", i === active ? "bg-white/[0.08] text-fg" : "text-fg/90")}>
                      <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", i === active ? "bg-accent text-accent-fg" : "bg-white/[0.06] text-muted")}><Icon className="size-4" /></span>
                      <span className="min-w-0 flex-1 truncate">{c.label}</span>
                      {c.hint && <span className="hidden max-w-[40%] truncate text-xs text-muted sm:inline">{c.hint}</span>}
                      {i === active && <CornerDownLeft className="size-3.5 shrink-0 text-muted" aria-hidden />}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between border-t border-line px-4 py-2 text-[11px] text-muted">
              <span>↑ ↓ to move · Enter to choose</span>
              <span>Ctrl / ⌘ + K</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
