"use client";
// SPDX-License-Identifier: AGPL-3.0-only

import { EQ_BANDS, EQ_PRESETS } from "@openfy/audio-engine";
import { PROVIDER_LABEL, formatDuration, type TrackDTO } from "@openfy/shared";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronDown, Gauge, Info, ListMusic, Maximize2, MicVocal, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, SlidersHorizontal, Moon, Trash2, Volume1, Volume2, VolumeX, X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { api, useApi } from "@/lib/api";
import { useMe } from "@/lib/session";
import { artistHref, currentTrack, isExternal, isRemote, usePlayer } from "@/lib/player";
import { ProviderDot, useDockState } from "./embed-dock";
import { LyricsView } from "./lyrics";
import { useEmbedSlot } from "@/lib/embed-slot";
import { LikeButton, Menu } from "./music";
import { toast } from "@/lib/toast";
import { Badge, Button, Cover, IconButton, Select, Switch, cn } from "./ui";

function useProgress() {
  return usePlayer(useShallow((s) => ({ position: s.position, duration: s.duration || (s.queue[s.index]?.durationMs ?? 0) / 1000 })));
}

export function Seekbar({ className }: { className?: string }) {
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration || (s.queue[s.index]?.durationMs ?? 0) / 1000);
  const seek = usePlayer((s) => s.seek);
  const [scrub, setScrub] = useState<number | null>(null);
  const shown = scrub ?? position;
  const pct = duration ? (shown / duration) * 100 : 0;
  return (
    <div className={cn("flex w-full items-center gap-2 text-[11px] tabular-nums text-muted", className)}>
      <span className="w-10 text-right">{formatDuration(shown * 1000)}</span>
      <input
        type="range"
        aria-label="Seek"
        min={0}
        max={duration || 1}
        step={0.1}
        value={shown}
        onChange={(e) => setScrub(Number(e.target.value))}
        onPointerUp={() => { if (scrub != null) seek(scrub); setScrub(null); }}
        onKeyUp={() => { if (scrub != null) seek(scrub); setScrub(null); }}
        className="range h-4 flex-1"
        style={{ ["--p" as string]: `${pct}%` }}
      />
      <span className="w-10">{formatDuration(duration * 1000)}</span>
    </div>
  );
}

export function TransportControls({ size = "md" }: { size?: "md" | "lg" }) {
  const s = usePlayer();
  const playing = s.status === "playing";
  const big = size === "lg";
  return (
    <div className={cn("flex items-center justify-center", big ? "gap-5" : "gap-2")}>
      <IconButton label={s.shuffle ? "Disable shuffle" : "Enable shuffle"} active={s.shuffle} onClick={s.toggleShuffle} size={big ? "md" : "sm"}><Shuffle className="size-4" /></IconButton>
      <IconButton label="Previous" onClick={s.previous} size={big ? "lg" : "sm"} className="text-fg"><SkipBack className={cn("fill-current", big ? "size-6" : "size-4")} /></IconButton>
      <button
        aria-label={playing ? "Pause" : "Play"}
        onClick={s.toggle}
        disabled={!s.queue.length}
        className={cn("grid place-items-center rounded-full bg-fg text-bg transition hover:scale-105 active:scale-95 disabled:opacity-40", big ? "size-16" : "size-9")}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={s.status === "loading" ? "loading" : playing ? "pause" : "play"}
            initial={{ scale: 0.4, opacity: 0, rotate: -45 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            exit={{ scale: 0.4, opacity: 0, rotate: 45 }}
            transition={{ type: "spring", bounce: 0.45, duration: 0.3 }}
            className="grid place-items-center"
          >
            {s.status === "loading" ? (
              <span className={cn("block animate-spin rounded-full border-2 border-bg/30 border-t-bg", big ? "size-6" : "size-4")} />
            ) : playing ? <Pause className={cn("fill-current", big ? "size-7" : "size-4")} /> : <Play className={cn("translate-x-[1px] fill-current", big ? "size-7" : "size-4")} />}
          </motion.span>
        </AnimatePresence>
      </button>
      <IconButton label="Next" onClick={() => s.next()} size={big ? "lg" : "sm"} className="text-fg"><SkipForward className={cn("fill-current", big ? "size-6" : "size-4")} /></IconButton>
      <IconButton label={`Repeat: ${s.repeat}`} active={s.repeat !== "off"} onClick={s.cycleRepeat} size={big ? "md" : "sm"}>
        {s.repeat === "one" ? <Repeat1 className="size-4" /> : <Repeat className="size-4" />}
      </IconButton>
    </div>
  );
}

export function VolumeControl({ className }: { className?: string }) {
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const setVolume = usePlayer((s) => s.setVolume);
  const toggleMute = usePlayer((s) => s.toggleMute);
  const v = muted ? 0 : volume;
  return (
    <div className={cn("flex items-center gap-1", className)}>
      <IconButton label={muted ? "Unmute" : "Mute"} size="sm" onClick={toggleMute}>
        {v === 0 ? <VolumeX className="size-4" /> : v < 0.5 ? <Volume1 className="size-4" /> : <Volume2 className="size-4" />}
      </IconButton>
      <input type="range" aria-label="Volume" min={0} max={1} step={0.01} value={v} onChange={(e) => setVolume(Number(e.target.value))} className="range h-4 w-24" style={{ ["--p" as string]: `${v * 100}%` }} />
    </div>
  );
}

/** Sleep timer: pause after N minutes or at the end of the current track. */
export function SleepTimer() {
  const sleep = usePlayer((s) => s.sleep);
  const setSleep = usePlayer((s) => s.setSleep);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!sleep.until) return;
    const t = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, [sleep.until]);
  const left = sleep.until ? Math.max(1, Math.ceil((sleep.until - Date.now()) / 60_000)) : null;
  const active = !!sleep.until || sleep.endOfTrack;
  const set = (v: number | "track" | null, msg: string) => { setSleep(v); toast.info(msg); };
  return (
    <div className="relative">
      <Menu
        label={active ? `Sleep timer on${left ? ` (${left} min left)` : " (end of track)"}` : "Sleep timer"}
        trigger={<span className={cn("relative grid place-items-center", active && "text-accent")}><Moon className="size-4" />{left && <span className="absolute -right-2.5 -top-2 rounded-full bg-accent px-1 text-[9px] font-bold tabular-nums text-accent-fg">{left}</span>}</span>}
        items={[
          ...[15, 30, 45, 60, 90].map((m) => ({ label: `In ${m} minutes`, icon: <Moon />, onClick: () => set(m, `Sleep timer: pausing in ${m} minutes`) })),
          { label: "At the end of this track", icon: <Moon />, onClick: () => set("track", "Sleep timer: pausing when this track ends") },
          { label: "Turn off sleep timer", icon: <X />, onClick: () => set(null, "Sleep timer off"), hidden: !active, danger: true },
        ]}
      />
    </div>
  );
}

export function SoundPanel() {
  const s = usePlayer();
  const { me, mutate } = useMe();
  const cur = s.queue[s.index];
  const profiles = me?.settings.eqProfiles ?? [];
  const [naming, setNaming] = useState<string | null>(null);
  const activeProfile = profiles.findIndex((p) => p.gains.every((g, i) => g === s.eqGains[i]));
  const presetValue = s.eqPreset in EQ_PRESETS ? s.eqPreset : activeProfile >= 0 ? `profile:${activeProfile}` : "custom";
  const saveProfiles = async (next: { name: string; gains: number[] }[], message: string) => {
    try {
      const r = await api<{ user: NonNullable<typeof me> }>("me/settings", { method: "PATCH", body: { eqProfiles: next } });
      await mutate({ user: r.user }, { revalidate: false });
      toast.success(message);
    } catch (e) { toast.error(e); }
  };
  const balanceLabel = Math.abs(s.balance) < 0.03 ? "Centre" : `${s.balance < 0 ? "L" : "R"} ${Math.round(Math.abs(s.balance) * 100)}%`;
  return (
    <div className="space-y-5">
      {isExternal(cur) && (
        <p className="rounded-xl bg-white/[0.05] p-3 text-xs text-muted">
          This song plays inside {PROVIDER_LABEL[cur.source]}&apos;s own player, so the sound settings below don&apos;t apply to it. They work for the OpenFy catalog, Audius and your local files.
        </p>
      )}
      <Select label="Equalizer preset" value={presetValue} onChange={(e) => {
        const v = e.target.value;
        if (v.startsWith("profile:")) { const p = profiles[Number(v.slice(8))]; if (p) s.setEq("custom", p.gains); }
        else if (v !== "custom") s.setEq(v);
      }}>
        <optgroup label="Presets">{Object.entries(EQ_PRESETS).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}</optgroup>
        {profiles.length > 0 && <optgroup label="My profiles">{profiles.map((p, i) => <option key={i} value={`profile:${i}`}>{p.name}</option>)}</optgroup>}
        <option value="custom" disabled>Custom</option>
      </Select>
      <div className="flex h-40 items-end justify-between gap-1">
        {EQ_BANDS.map((f, i) => (
          <label key={f} className="flex h-full flex-1 flex-col items-center gap-1 text-[10px] text-muted">
            <span className="tabular-nums">{(s.eqGains[i] ?? 0) > 0 ? "+" : ""}{s.eqGains[i] ?? 0}</span>
            <input
              type="range"
              aria-label={`${f} Hz`}
              min={-12}
              max={12}
              step={1}
              value={s.eqGains[i] ?? 0}
              onChange={(e) => { const g = [...s.eqGains]; g[i] = Number(e.target.value); s.setEq("custom", g); }}
              className="h-full w-4 accent-[var(--ofy-accent)] [writing-mode:vertical-lr] [direction:rtl]"
            />
            <span>{f >= 1000 ? `${f / 1000}k` : f}</span>
          </label>
        ))}
      </div>
      {me && (naming === null ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={profiles.length >= 12} onClick={() => setNaming("")}>Save as profile</Button>
          {activeProfile >= 0 && <Button size="sm" variant="ghost" onClick={() => void saveProfiles(profiles.filter((_, i) => i !== activeProfile), `Deleted "${profiles[activeProfile]!.name}"`)}>Delete profile</Button>}
        </div>
      ) : (
        <form className="flex gap-2" onSubmit={(e) => {
          e.preventDefault();
          const name = naming.trim().slice(0, 40);
          if (!name) return;
          void saveProfiles([...profiles.filter((p) => p.name !== name), { name, gains: [...s.eqGains] }].slice(-12), `Saved "${name}"`).then(() => setNaming(null));
        }}>
          <input autoFocus value={naming} onChange={(e) => setNaming(e.target.value)} maxLength={40} placeholder="Profile name" aria-label="Profile name" className="h-9 min-w-0 flex-1 rounded-lg bg-white/[0.06] px-3 text-sm outline-none ring-1 ring-line focus:ring-accent" />
          <Button size="sm" variant="primary" type="submit" disabled={!naming.trim()}>Save</Button>
          <Button size="sm" variant="ghost" type="button" onClick={() => setNaming(null)}>Cancel</Button>
        </form>
      ))}
      <label className="block space-y-1.5">
        <span className="flex justify-between text-xs font-medium text-muted"><span>Bass boost</span><span>{s.bass ? `+${s.bass} dB` : "Off"}</span></span>
        <input type="range" min={0} max={12} step={1} value={s.bass} onChange={(e) => s.setBass(Number(e.target.value))} className="w-full accent-[var(--ofy-accent)]" aria-label="Bass boost" />
      </label>
      <label className="block space-y-1.5">
        <span className="flex justify-between text-xs font-medium text-muted"><span>Balance</span><button type="button" className="hover:text-fg" onClick={() => s.setBalance(0)} title="Centre">{balanceLabel}</button></span>
        <input type="range" min={-1} max={1} step={0.05} value={s.balance} onChange={(e) => s.setBalance(Number(e.target.value))} onDoubleClick={() => s.setBalance(0)} className="w-full accent-[var(--ofy-accent)]" aria-label="Stereo balance" />
      </label>
      <label className="block space-y-1.5">
        <span className="flex justify-between text-xs font-medium text-muted"><span>Crossfade</span><span>{s.crossfade ? `${s.crossfade}s` : "Off"}</span></span>
        <input type="range" min={0} max={12} step={1} value={s.crossfade} onChange={(e) => s.setCrossfade(Number(e.target.value))} className="w-full accent-[var(--ofy-accent)]" aria-label="Crossfade seconds" />
      </label>
      <label className="block space-y-1.5">
        <span className="flex justify-between text-xs font-medium text-muted"><span>Playback speed</span><span>{s.rate.toFixed(2)}×</span></span>
        <input type="range" min={0.5} max={2} step={0.05} value={s.rate} onChange={(e) => s.setRate(Number(e.target.value))} className="w-full accent-[var(--ofy-accent)]" aria-label="Playback speed" />
      </label>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span><span className="block font-medium">Normalize volume</span><span className="text-xs text-muted">Dynamic compression for even loudness</span></span>
        <Switch checked={s.normalize} onChange={s.setNormalize} label="Normalize volume" />
      </div>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span><span className="block font-medium">Mono</span><span className="text-xs text-muted">Both channels in each ear (one earbud, one-sided hearing)</span></span>
        <Switch checked={s.mono} onChange={s.setMono} label="Mono audio" />
      </div>
      <p className="text-xs text-muted">Changes apply instantly. Bass, balance and mono are kept on this device; save the rest as defaults in Settings → Playback.</p>
    </div>
  );
}

function Popover({ open, onClose, children, className }: { open: boolean; onClose: () => void; children: React.ReactNode; className?: string }) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={onClose} />
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className={cn("hairline absolute bottom-full z-50 mb-3 rounded-2xl bg-elevated p-4 shadow-2xl", className)}>
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export function PlayerBar() {
  const track = usePlayer(currentTrack);
  const panel = usePlayer((s) => s.panel);
  const setPanel = usePlayer((s) => s.setPanel);
  const rate = usePlayer((s) => s.rate);
  const context = usePlayer((s) => s.context);
  const [sound, setSound] = useState(false);
  const router = useRouter();
  const { position, duration } = useProgress();

  return (
    <>
      {/* Mobile mini player */}
      <div className="px-2 pb-1 lg:hidden">
        {track && (
          <div className="glass hairline relative overflow-hidden rounded-2xl">
            <div className="flex items-center gap-3 p-2">
              <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => router.push("/now-playing")} aria-label="Open now playing">
                <Cover src={track.coverUrl} alt="" className="size-11 shrink-0" rounded="rounded-lg" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{track.title}</span>
                  <span className="block truncate text-xs text-muted">{track.artist}</span>
                </span>
              </button>
              {track.source === "catalog" && <LikeButton track={{ id: track.id }} />}
              <MiniPlay />
            </div>
            <div className="absolute inset-x-3 bottom-0 h-0.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-fg" style={{ width: `${duration ? (position / duration) * 100 : 0}%` }} />
            </div>
          </div>
        )}
      </div>

      {/* Desktop bar */}
      <div className="hidden h-[84px] grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] items-center gap-4 px-4 lg:grid">
        <div className="flex min-w-0 items-center gap-3">
          {track ? (
            <>
              <Link href="/now-playing" className="group relative size-14 shrink-0" aria-label="Open now playing">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.div key={track.key} initial={{ opacity: 0, scale: 0.7, rotate: -8 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} exit={{ opacity: 0, scale: 0.7, rotate: 8 }} transition={{ type: "spring", bounce: 0.3, duration: 0.45 }}>
                    <Cover src={track.coverUrl} alt="" className="size-14 shadow-lg transition group-hover:brightness-75" rounded="rounded-lg" />
                  </motion.div>
                </AnimatePresence>
                <Maximize2 className="absolute right-1 top-1 size-3.5 opacity-0 drop-shadow transition group-hover:opacity-100" />
              </Link>
              <motion.div key={track.key} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="min-w-0">
                <Link href="/now-playing" className="block truncate text-sm font-semibold hover:underline">{track.title}</Link>
                <div className="flex min-w-0 items-center gap-2 text-xs text-muted">
                  {artistHref(track) ? <Link href={artistHref(track)!} className="truncate hover:text-fg hover:underline">{track.artist}</Link> : <span className="truncate">{track.artist}</span>}
                  {track.source === "local" && <Badge>Local</Badge>}
                  {isRemote(track) && <Badge><ProviderDot provider={track.source} className="mr-1" />{PROVIDER_LABEL[track.source]}</Badge>}
                </div>
                {context && <p className="truncate text-[10px] uppercase tracking-wider text-muted/70">Playing from {context.href ? <Link href={context.href} className="hover:underline">{context.label}</Link> : context.label}</p>}
              </motion.div>
              {track.source === "catalog" && <LikeButton track={{ id: track.id }} />}
            </>
          ) : (
            <p className="text-sm text-muted">Pick something to play — your music will appear here.</p>
          )}
        </div>
        <div className="flex flex-col items-center gap-1">
          <TransportControls />
          <Seekbar className="max-w-xl" />
        </div>
        <div className="flex items-center justify-end gap-1">
          {rate !== 1 && <Badge tone="accent">{rate.toFixed(2)}×</Badge>}
          <IconButton label="Lyrics" size="sm" active={panel === "lyrics"} onClick={() => setPanel("lyrics")}><MicVocal className="size-4" /></IconButton>
          <IconButton label="Queue" size="sm" active={panel === "queue"} onClick={() => setPanel("queue")}><ListMusic className="size-4" /></IconButton>
          <IconButton label="Track details" size="sm" active={panel === "details"} onClick={() => setPanel("details")}><Info className="size-4" /></IconButton>
          <div className="relative">
            <IconButton label="Sound: equalizer, crossfade, speed" size="sm" active={sound} onClick={() => setSound(!sound)}><SlidersHorizontal className="size-4" /></IconButton>
            <Popover open={sound} onClose={() => setSound(false)} className="right-0 w-80"><SoundPanel /></Popover>
          </div>
          <SleepTimer />
          <VolumeControl />
          <IconButton label="Full screen player" size="sm" onClick={() => router.push("/now-playing?fs=1")}><Maximize2 className="size-4" /></IconButton>
        </div>
      </div>
    </>
  );
}

function MiniPlay() {
  const playing = usePlayer((s) => s.status === "playing");
  const toggle = usePlayer((s) => s.toggle);
  return (
    <button aria-label={playing ? "Pause" : "Play"} onClick={toggle} className="grid size-10 shrink-0 place-items-center rounded-full text-fg">
      {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
    </button>
  );
}

// ── Right panel ──────────────────────────────────────────────────
export function RightPanel() {
  const panel = usePlayer((s) => s.panel);
  const setPanel = usePlayer((s) => s.setPanel);
  const { ext, slotted } = useDockState();
  const path = usePathname();
  // While a YouTube/SoundCloud song plays, the panels live in the player column instead; Now
  // Playing has its own queue, sound, details and lyrics.
  if (!panel || (ext && !slotted) || path === "/now-playing") return null;
  return (
    <aside className="glass hairline m-2 ml-0 hidden w-80 shrink-0 flex-col overflow-hidden rounded-2xl xl:flex">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold capitalize">{panel === "details" ? "Track details" : panel}</h2>
        <IconButton label="Close panel" size="sm" onClick={() => setPanel(null)}><X className="size-4" /></IconButton>
      </div>
      <div className={cn("min-h-0 flex-1 p-3", panel === "lyrics" ? "flex flex-col overflow-hidden" : "overflow-y-auto")}>{panel === "queue" ? <QueueList /> : panel === "lyrics" ? <CurrentLyrics /> : <DetailsView />}</div>
    </aside>
  );
}

const PANELS = [
  { id: "queue", label: "Queue", Icon: ListMusic },
  { id: "lyrics", label: "Lyrics", Icon: MicVocal },
  { id: "details", label: "Details", Icon: Info },
] as const;

/**
 * Large screens: a column the layout reserves for the official YouTube/SoundCloud player (the dock
 * sits over its top card), with the queue, lyrics or details below — so the player never covers
 * the page. Not shown when a page slot (Now Playing) already shows the video.
 */
export function EmbedColumn() {
  const { ext, slotted } = useDockState();
  const setDesk = useEmbedSlot((s) => s.setDesk);
  const panel = usePlayer((s) => s.panel) ?? "queue";
  const setPanel = usePlayer((s) => s.setPanel);
  if (!ext || slotted) return null;
  return (
    <motion.aside
      initial={{ opacity: 0, width: 0 }}
      animate={{ opacity: 1, width: 332 }}
      transition={{ type: "spring", bounce: 0.15, duration: 0.5 }}
      aria-label="Player and queue"
      className="m-2 ml-0 hidden shrink-0 flex-col gap-2 overflow-hidden lg:flex"
    >
      <div ref={setDesk} className="h-[300px] w-[332px] shrink-0 rounded-2xl" />
      <div className="glass hairline flex min-h-0 w-[332px] flex-1 flex-col overflow-hidden rounded-2xl">
        <div role="tablist" aria-label="Player panels" className="flex gap-1 border-b border-line p-2">
          {PANELS.map(({ id, label, Icon }) => (
            <button key={id} role="tab" aria-selected={panel === id} onClick={() => panel !== id && setPanel(id)}
              className={cn("inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition", panel === id ? "bg-white/[0.08] text-fg" : "text-muted hover:bg-white/[0.04] hover:text-fg")}>
              <Icon className="size-3.5" />{label}
            </button>
          ))}
        </div>
        <div className={cn("min-h-0 flex-1 p-3", panel === "lyrics" ? "flex flex-col overflow-hidden" : "overflow-y-auto")}>{panel === "queue" ? <QueueList /> : panel === "lyrics" ? <CurrentLyrics /> : <DetailsView />}</div>
      </div>
    </motion.aside>
  );
}

/** Small screens: a strip above the player bar reserved for the official player. */
export function EmbedStrip() {
  const { ext, slotted } = useDockState();
  const setMobile = useEmbedSlot((s) => s.setMobile);
  if (!ext || slotted) return null;
  return (
    <div className="px-2 pb-1 lg:hidden">
      <div ref={setMobile} className="h-[200px] rounded-2xl" />
    </div>
  );
}

export function QueueList() {
  const s = usePlayer();
  const [drag, setDrag] = useState<number | null>(null);
  const cur = s.queue[s.index];
  const upcoming = s.queue.slice(s.index + 1);
  return (
    <div className="space-y-4">
      {cur && (
        <div>
          <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted">Now playing</p>
          <QueueRow t={cur} active />
        </div>
      )}
      <div>
        <div className="mb-2 flex items-center justify-between px-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">{s.radio ? `Up next · ${s.radio.label}` : "Up next"}</p>
          {!!upcoming.length && <button onClick={s.clearUpcoming} className="text-xs text-muted hover:text-fg">Clear</button>}
        </div>
        {!upcoming.length && <p className="px-1 text-sm text-muted">Nothing queued. {s.autoplayRadio ? "Radio will continue when this ends." : ""}</p>}
        {upcoming.map((t, j) => {
          const i = s.index + 1 + j;
          return (
            <div key={t.key} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag != null) s.move(drag, i); setDrag(null); }}>
              <QueueRow t={t} onPlay={() => s.jumpTo(i)} onRemove={() => s.removeAt(i)} />
            </div>
          );
        })}
      </div>
      {!!s.sessionHistory.length && (
        <div>
          <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted">Recently played (this session)</p>
          {s.sessionHistory.slice(1, 11).map((t) => <QueueRow key={`h-${t.key}`} t={t} dim />)}
        </div>
      )}
    </div>
  );
}

function QueueRow({ t, active, onPlay, onRemove, dim }: { t: ReturnType<typeof currentTrack> & object; active?: boolean; onPlay?: () => void; onRemove?: () => void; dim?: boolean }) {
  return (
    <div className={cn("group flex items-center gap-3 rounded-xl p-1.5 hover:bg-white/[0.05]", dim && "opacity-60")}>
      <button onClick={onPlay} disabled={!onPlay} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Play ${t.title}`}>
        <Cover src={t.coverUrl} alt="" className="size-10 shrink-0" rounded="rounded-md" />
        <span className="min-w-0">
          <span className={cn("block truncate text-sm font-medium", active && "text-accent")}>{t.title}</span>
          <span className="block truncate text-xs text-muted">{t.artist}</span>
        </span>
      </button>
      {onRemove && <IconButton label={`Remove ${t.title} from queue`} size="sm" className="opacity-0 group-hover:opacity-100" onClick={onRemove}><Trash2 className="size-3.5" /></IconButton>}
    </div>
  );
}

function CurrentLyrics() {
  const track = usePlayer(currentTrack);
  return <LyricsView track={track} className="h-full" />;
}

export function DetailsView() {
  const track = usePlayer(currentTrack);
  const { data } = useApi<{ track: TrackDTO }>(track?.source === "catalog" ? `tracks/${track.id}` : null);
  if (!track) return <p className="p-2 text-sm text-muted">Nothing playing.</p>;
  const t = data?.track;
  const row = (k: string, v: React.ReactNode) => v != null && v !== "" && <div className="flex justify-between gap-4 border-b border-line py-2 text-sm"><span className="text-muted">{k}</span><span className="text-right">{v}</span></div>;
  return (
    <div className="space-y-4 p-1">
      <Cover src={track.coverUrl} alt="" className="aspect-square w-full" rounded="rounded-xl" />
      <div>
        <p className="text-lg font-bold">{track.title}</p>
        <p className="text-sm text-muted">{track.artist}</p>
      </div>
      <div>
        {row("Album", track.album)}
        {row("BPM", t?.bpm ?? track.bpm)}
        {row("Key", t?.musicalKey ? `${t.musicalKey} (${t.camelotKey})` : null)}
        {row("Energy", t?.energy != null ? `${Math.round(t.energy * 100)}%` : null)}
        {row("Mood", t?.moods.join(", "))}
        {row("Genre", t?.genre?.name)}
        {row("Duration", track.durationMs ? formatDuration(track.durationMs) : null)}
        {row("Source", track.source === "local" ? "Local file (on this device)" : isExternal(track) ? (
          <a href={track.externalUrl} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">{PROVIDER_LABEL[track.source]} (official player)</a>
        ) : track.source === "audius" ? (
          <a href={track.externalUrl} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">Audius (streamed from the Audius network)</a>
        ) : "OpenFy catalog")}
      </div>
      {t && (
        <div className="rounded-xl bg-white/[0.04] p-3 text-xs text-muted">
          <p className="mb-1 font-semibold text-fg">License</p>
          <p>{t.license.replace(/_/g, " ")} · {t.licenseHolder}</p>
          {t.attribution && <p className="mt-1">{t.attribution}</p>}
          {t.licenseUrl && <a className="mt-1 inline-block text-accent hover:underline" href={t.licenseUrl} target="_blank" rel="noreferrer">License text</a>}
        </div>
      )}
    </div>
  );
}

export function SpeedIcon() { return <Gauge className="size-4" />; }
export function CollapseIcon() { return <ChevronDown className="size-5" />; }
