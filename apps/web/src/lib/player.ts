// SPDX-License-Identifier: AGPL-3.0-only
// Global player state (zustand) bound to the AudioEngine singleton.
"use client";

import { AudioEngine, EQ_PRESETS, type EngineState } from "@openfy/audio-engine";
import { audiusStreamUrl, canJoinQueue, PROVIDERS, sessionFor, smartShuffle, soundCloudUrnFromWidgetTrack, type ExternalItemDTO, type SoundCloudTrackDTO, type TrackDTO, type WorldTrackDTO } from "@openfy/shared";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api } from "./api";
import { embeds } from "./embeds";
import { addHistory, getCover, getFile, type LocalTrack } from "./local-db";
import { toast } from "./toast";

export interface PlayerTrack {
  key: string; // unique per queue entry
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  album?: string | null;
  albumId?: string | null;
  coverUrl: string;
  durationMs: number;
  /** "audius" streams through the OpenFy engine; "youtube"/"soundcloud" play in official embeds. */
  source: "catalog" | "local" | "youtube" | "soundcloud" | "audius";
  streamUrl?: string;
  /** YouTube video id / SoundCloud API track URL / Audius track id for external items. */
  externalId?: string;
  externalUrl?: string;
  bpm?: number | null;
  camelotKey?: string | null;
  explicit?: boolean;
}

export type Repeat = "off" | "all" | "one";
export interface PlayContext { type: string; id?: string; label: string; href?: string }
export type RadioSeed = { type: "track" | "artist" | "genre" | "mood" | "dna" | "world-track" | "world-artist" | "world-genre" | "world-youtube" | "world-ytsong" | "world-ytartist" | "world-ytgenre" | "soundcloud"; id: string; label: string };

const visitorRegion = () => {
  try { return new Intl.Locale(navigator.language).maximize().region ?? "US"; } catch { return "US"; }
};

/** Fetches a round of a radio station (OpenFy catalog or world catalog). */
async function radioRound(seed: RadioSeed, round: number, exclude: string[]): Promise<PlayerTrack[]> {
  if (seed.type === "soundcloud") {
    // SoundCloud-only station: tracks SoundCloud relates to the seed (never mixed with other sources).
    if (round > 3) return [];
    const { tracks } = await api<{ tracks: SoundCloudTrackDTO[] }>(`soundcloud/tracks/${encodeURIComponent(seed.id)}/related`);
    const seen = new Set(exclude);
    return tracks.filter((t) => t.access !== "blocked" && !seen.has(`soundcloud:${t.id}`)).map(fromSoundCloud);
  }
  if (seed.type.startsWith("world-")) {
    const ex = exclude.filter((id) => /^(audius|youtube):/.test(id)).map((id) => id.slice(id.indexOf(":") + 1)).slice(-80).join(",");
    const region = seed.type.startsWith("world-yt") ? `&region=${visitorRegion()}` : "";
    const { items } = await api<{ items: WorldTrackDTO[] }>(`world/radio?type=${seed.type.slice(6)}&id=${encodeURIComponent(seed.id)}&round=${round}&exclude=${ex}${region}`);
    return items.map(fromWorld);
  }
  const { items } = await api<{ items: TrackDTO[] }>(`recommendations/radio?type=${seed.type}&id=${encodeURIComponent(seed.id)}&round=${round}&exclude=${exclude.join(",")}`);
  return items.map(fromDTO);
}

/** Whether this server can search SoundCloud's API (set from /api/v1/providers): enables SoundCloud radio. */
let soundCloudSearchOn = false;
export const setSoundCloudSearch = (on: boolean) => { soundCloudSearchOn = on; };

/** The engine may process this source's audio (EQ, crossfade, gapless): embeds are never touched. */
export const engineProcesses = (t: Pick<PlayerTrack, "source"> | null | undefined) => !!t && PROVIDERS[t.source].rules.audioProcessing;

let keySeq = 0;
const newKey = () => `${Date.now().toString(36)}-${(keySeq++).toString(36)}`;

export const fromDTO = (t: TrackDTO): PlayerTrack => ({
  key: newKey(), id: t.id, title: t.title, artist: t.artist.name, artistId: t.artist.id, album: t.album?.title ?? null, albumId: t.album?.id ?? null,
  coverUrl: t.coverUrl, durationMs: t.durationMs, source: "catalog", streamUrl: t.streamUrl, bpm: t.bpm, camelotKey: t.camelotKey, explicit: t.explicit,
});

export const isExternal = (t: { source: PlayerTrack["source"] } | null | undefined): t is PlayerTrack & { source: "youtube" | "soundcloud" } =>
  t?.source === "youtube" || t?.source === "soundcloud";

/** Any third-party source (embedded or streamed from Audius). */
export const isRemote = (t: { source: PlayerTrack["source"] } | null | undefined): t is PlayerTrack & { source: "youtube" | "soundcloud" | "audius" } =>
  isExternal(t) || t?.source === "audius";

export const fromExternal = (e: ExternalItemDTO): PlayerTrack => ({
  key: newKey(), id: `${e.provider}:${e.externalId}`, title: e.title, artist: e.author, album: null,
  coverUrl: e.thumbnailUrl || `/api/v1/art/album/${encodeURIComponent(e.externalId)}`, durationMs: 0, source: e.provider, externalId: e.externalId, externalUrl: e.url,
  streamUrl: e.provider === "audius" ? audiusStreamUrl(e.externalId) : undefined,
});

/** Link to the track's artist page, if it has one. */
export const artistHref = (t: Pick<PlayerTrack, "artistId" | "source">) =>
  !t.artistId ? null
    : t.source === "audius" ? `/world/artist/${encodeURIComponent(t.artistId)}`
    : t.source === "youtube" ? `/world/youtube/${encodeURIComponent(t.artistId)}`
    : t.source === "soundcloud" ? `/soundcloud/creator/${encodeURIComponent(t.artistId)}`
    : `/artist/${t.artistId}`;

/** SoundCloud API result → queue entry (plays in SoundCloud's official widget). */
export const fromSoundCloud = (t: SoundCloudTrackDTO): PlayerTrack => ({
  key: newKey(), id: `soundcloud:${t.id}`, title: t.title, artist: t.artist, artistId: t.uploader.urn || undefined, album: null,
  coverUrl: t.artworkUrl || `/api/v1/art/album/${encodeURIComponent(t.urn)}`, durationMs: t.durationMs, source: "soundcloud",
  externalId: t.id, externalUrl: t.url, bpm: t.bpm,
});

/** World catalog item (Audius or YouTube) → queue entry. */
export const fromWorld = (t: WorldTrackDTO): PlayerTrack => ({
  key: newKey(), id: `${t.provider}:${t.id}`, title: t.title, artist: t.artist, artistId: t.artistId ?? undefined, album: null,
  coverUrl: t.artworkUrl, durationMs: t.durationMs, source: t.provider, externalId: t.id, externalUrl: t.url, bpm: t.bpm,
  streamUrl: t.provider === "audius" ? audiusStreamUrl(t.id) : undefined,
});

export const fromLocal = (t: LocalTrack): PlayerTrack => ({
  key: newKey(), id: t.id, title: t.title, artist: t.artist, album: t.album, coverUrl: t.hasCover ? `local-cover:${t.id}` : `/api/v1/art/album/${t.id}`,
  durationMs: t.durationMs, source: "local", bpm: t.bpm,
});

interface PlayerState {
  /** Sleep timer: pause at a time, or when the current track ends. */
  sleep: { until: number | null; endOfTrack: boolean };
  setSleep: (v: number | "track" | null) => void;
  queue: PlayerTrack[];
  index: number;
  unshuffled: PlayerTrack[] | null;
  shuffle: boolean;
  repeat: Repeat;
  status: EngineState;
  position: number; // seconds
  duration: number;
  buffered: number;
  volume: number;
  muted: boolean;
  rate: number;
  crossfade: number;
  eqPreset: string;
  eqGains: number[];
  normalize: boolean;
  /** Preload the next song so it starts with no loading gap (OpenFy catalog and Audius). */
  gapless: boolean;
  /** Bass boost in dB (0–12), balance (−1 left … 1 right) and mono: per device. */
  bass: number;
  balance: number;
  mono: boolean;
  autoplayRadio: boolean;
  privateSession: boolean;
  context: PlayContext | null;
  radio: (RadioSeed & { round: number }) | null;
  panel: "queue" | "lyrics" | "details" | "assistant" | null;
  sessionHistory: PlayerTrack[];
  error: string | null;
  loggedIn: boolean;

  playTracks: (tracks: PlayerTrack[], start?: number, context?: PlayContext | null) => void;
  playDTOs: (tracks: TrackDTO[], start?: number, context?: PlayContext | null) => void;
  toggle: () => void;
  play: () => void;
  pause: () => void;
  next: (opts?: { auto?: boolean; crossfade?: boolean }) => void;
  previous: () => void;
  seek: (sec: number) => void;
  jumpTo: (i: number) => void;
  /** Adds songs to the queue; false (with an explanation shown) when their source can't join it. */
  addToQueue: (tracks: PlayerTrack[], mode?: "next" | "end") => boolean;
  removeAt: (i: number) => void;
  move: (from: number, to: number) => void;
  clearUpcoming: () => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setRate: (r: number) => void;
  setCrossfade: (s: number) => void;
  setEq: (preset: string, gains?: number[]) => void;
  setNormalize: (on: boolean) => void;
  setBass: (db: number) => void;
  setBalance: (pan: number) => void;
  setMono: (on: boolean) => void;
  setPanel: (p: PlayerState["panel"]) => void;
  startRadio: (seed: RadioSeed) => Promise<void>;
  applySettings: (s: Partial<{ crossfadeSec: number; eqPreset: string; eqGains: number[]; normalize: boolean; gapless: boolean; defaultSpeed: number; autoplayRadio: boolean; privateSession: boolean }>, loggedIn: boolean) => void;
}

// ── Engine singleton ─────────────────────────────────────────────
let engine: AudioEngine | null = null;
let currentObjectUrl: string | null = null;
const listened = { key: "", ms: 0, lastPos: 0 };
let sleepTimer: ReturnType<typeof setTimeout> | null = null;
let sleepFade: { base: number; timer: ReturnType<typeof setInterval> } | null = null;
/** Stops a sleep-timer fade and puts the volume back where the listener had it. */
function cancelSleepFade() {
  if (!sleepFade) return;
  clearInterval(sleepFade.timer);
  getEngine()?.setVolume(sleepFade.base);
  embeds.setVolume(sleepFade.base);
  sleepFade = null;
}

export function getEngine(): AudioEngine | null {
  if (typeof window === "undefined") return null;
  if (!engine) {
    engine = new AudioEngine();
    const s = usePlayer.getState();
    engine.setVolume(s.volume);
    engine.setMuted(s.muted);
    engine.setRate(s.rate);
    engine.setCrossfade(s.crossfade);
    engine.setEq(s.eqGains);
    engine.setNormalize(s.normalize);
    engine.setBass(s.bass);
    engine.setBalance(s.balance);
    engine.setMono(s.mono);
    const ext = () => isExternal(usePlayer.getState().queue[usePlayer.getState().index]);
    engine.on("time", ({ current, duration, buffered }) => {
      if (ext()) return;
      const delta = current - listened.lastPos;
      if (delta > 0 && delta < 1.5 && usePlayer.getState().status === "playing") listened.ms += delta * 1000;
      listened.lastPos = current;
      usePlayer.setState({ position: current, duration: duration || (usePlayer.getState().queue[usePlayer.getState().index]?.durationMs ?? 0) / 1000, buffered });
      if (duration > 0 && duration - current < 20) preloadNext();
      reportPosition(current, duration);
    });
    engine.on("state", (status) => !ext() && usePlayer.setState({ status, ...(status === "playing" ? { error: null } : {}) }));
    engine.on("nearEnd", () => {
      if (ext() || usePlayer.getState().sleep.endOfTrack) return;
      const s = usePlayer.getState();
      if (s.repeat === "one") return;
      if (s.index < s.queue.length - 1 || s.repeat === "all") s.next({ auto: true, crossfade: true });
    });
    engine.on("ended", () => {
      if (ext()) return;
      const s = usePlayer.getState();
      if (s.repeat === "one") { engine!.seek(0); void engine!.play(); flushListen(true); return; }
      s.next({ auto: true });
    });
    engine.on("error", ({ message }) => {
      if (ext()) return;
      usePlayer.setState({ error: message });
      toast.error(message);
    });
  }
  return engine;
}

// ── External (YouTube / SoundCloud) players ──────────────────────
if (typeof window !== "undefined") {
  const active = () => isExternal(usePlayer.getState().queue[usePlayer.getState().index]);
  embeds.on({
    time: (current, duration) => {
      if (!active()) return;
      const delta = current - listened.lastPos;
      if (delta > 0 && delta < 1.5 && usePlayer.getState().status === "playing") listened.ms += delta * 1000;
      listened.lastPos = current;
      usePlayer.setState({ position: current, duration, buffered: 0 });
      reportPosition(current, duration);
    },
    state: (status) => active() && usePlayer.setState({ status, ...(status === "playing" ? { error: null } : {}) }),
    ended: () => {
      if (!active()) return;
      const s = usePlayer.getState();
      if (s.repeat === "one") { embeds.seek(0); embeds.play(); return; }
      s.next({ auto: true });
    },
    error: (message) => {
      if (!active()) return;
      usePlayer.setState({ error: message, status: "error" });
      toast.error(message);
      // Skip unplayable items (removed / embedding disabled) like a broken file would be.
      const s = usePlayer.getState();
      if (s.index < s.queue.length - 1) setTimeout(() => { if (usePlayer.getState().error === message) usePlayer.getState().next({ auto: true }); }, 2500);
    },
  });
}

/** Gapless: near the end of a song, load the next one on the engine's idle deck. */
let preloadedFor: string | null = null;
function preloadNext() {
  const s = usePlayer.getState();
  const cur = s.queue[s.index];
  if (!s.gapless || s.crossfade > 0 || !cur || preloadedFor === cur.key || s.repeat === "one" || s.sleep.endOfTrack) return;
  const next = s.queue[s.index + 1] ?? (s.repeat === "all" ? s.queue[0] : undefined);
  preloadedFor = cur.key;
  // Local files load instantly from IndexedDB; embedded players can't be preloaded.
  if (!next || (next.source !== "catalog" && next.source !== "audius")) return;
  const src = next.source === "catalog" ? next.streamUrl ?? `/api/v1/tracks/${next.id}/stream` : next.streamUrl ?? audiusStreamUrl(next.externalId ?? "");
  getEngine()?.preload(src);
}

/** Lock-screen / system media controls: keep the position and duration up to date (≈1/s). */
let lastPositionReport = 0;
function reportPosition(current: number, duration: number) {
  if (!("mediaSession" in navigator) || !navigator.mediaSession.setPositionState || !(duration > 0)) return;
  const now = Date.now();
  if (now - lastPositionReport < 1000) return;
  lastPositionReport = now;
  const s = usePlayer.getState();
  try {
    navigator.mediaSession.setPositionState({ duration, position: Math.min(current, duration), playbackRate: isExternal(s.queue[s.index]) ? 1 : s.rate });
  } catch { /* invalid state while switching tracks */ }
}

async function resolveSrc(t: PlayerTrack): Promise<string | null> {
  if (isExternal(t)) return null;
  if (t.source === "catalog") return t.streamUrl ?? `/api/v1/tracks/${t.id}/stream`;
  if (t.source === "audius") return t.streamUrl ?? audiusStreamUrl(t.externalId ?? "");
  const blob = await getFile(t.id);
  if (!blob) {
    toast.error(`"${t.title}" is no longer in your local library.`);
    return null;
  }
  if (currentObjectUrl) setTimeout(((u: string) => () => URL.revokeObjectURL(u))(currentObjectUrl), 15_000); // keep alive during crossfade
  currentObjectUrl = URL.createObjectURL(blob);
  return currentObjectUrl;
}

/** Reports the finished/skipped listen of the current queue entry. */
function flushListen(completed = false) {
  const s = usePlayer.getState();
  const t = s.queue.find((q) => q.key === listened.key);
  const ms = Math.round(listened.ms);
  listened.ms = 0;
  if (!t || ms < 5000 || t.source === "soundcloud") return;
  if (t.source === "audius" || t.source === "youtube") {
    // World-catalog listens count toward stats too (the server verifies the item).
    if (!s.loggedIn || s.privateSession || !t.externalId) return;
    const dur = t.durationMs || usePlayer.getState().duration * 1000;
    const done = completed || (dur > 0 && ms >= dur * 0.9);
    void api("world/plays", { body: { provider: t.source, id: t.externalId, msPlayed: Math.min(ms, 6 * 3600_000), completed: done, skipped: !done && ms < 30_000, source: (s.context?.type ?? "unknown").slice(0, 32) } }).catch(() => undefined);
    return;
  }
  if (t.source === "local") {
    void addHistory({ trackId: t.id, title: t.title, artist: t.artist, playedAt: Date.now(), msPlayed: ms });
    return;
  }
  if (!s.loggedIn || s.privateSession) return;
  const done = completed || ms >= t.durationMs * 0.9;
  void api("plays", { body: { trackId: t.id, msPlayed: ms, completed: done, skipped: !done && ms < 30_000, source: (s.radio ? "radio" : s.context?.type ?? "unknown").slice(0, 32) } }).catch(() => undefined);
}

async function loadCurrent(opts: { autoplay?: boolean; crossfade?: boolean; startAt?: number } = {}) {
  const e = getEngine();
  const s = usePlayer.getState();
  const t = s.queue[s.index];
  if (!e || !t) return;
  listened.key = t.key;
  listened.ms = 0;
  listened.lastPos = opts.startAt ?? 0;
  usePlayer.setState({ position: opts.startAt ?? 0, duration: t.durationMs / 1000, error: null, sessionHistory: [t, ...s.sessionHistory.filter((h) => h.id !== t.id)].slice(0, 50) });
  if (isExternal(t)) {
    if (e.state !== "idle") e.stop();
    void embeds.load(t.source, t.externalId!, { autoplay: opts.autoplay ?? true, startAt: opts.startAt, volume: s.volume, muted: s.muted });
    void updateMediaSession(t);
    window.dispatchEvent(new CustomEvent("openfy:trackchange", { detail: t }));
    maybeExtendRadio();
    return;
  }
  embeds.stop();
  const src = await resolveSrc(t);
  if (!src) return;
  await e.load(src, { autoplay: opts.autoplay ?? true, crossfade: opts.crossfade, startAt: opts.startAt });
  void updateMediaSession(t);
  window.dispatchEvent(new CustomEvent("openfy:trackchange", { detail: t }));
  maybeExtendRadio();
}

async function updateMediaSession(t: PlayerTrack) {
  if (!("mediaSession" in navigator)) return;
  let art = t.coverUrl;
  if (art.startsWith("local-cover:")) {
    const blob = await getCover(t.id);
    art = blob ? URL.createObjectURL(blob) : "";
  }
  navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album ?? "", artwork: art ? [{ src: art, sizes: "512x512" }] : [] });
}

let radioLoading = false;
function maybeExtendRadio() {
  const s = usePlayer.getState();
  if (!s.radio || radioLoading || s.queue.length - s.index > 3) return;
  radioLoading = true;
  const exclude = s.queue.slice(-60).map((q) => q.id);
  radioRound(s.radio, s.radio.round + 1, exclude)
    .then((items) => {
      const cur = usePlayer.getState();
      if (!cur.radio) return;
      usePlayer.setState({ queue: [...cur.queue, ...items], radio: { ...cur.radio, round: cur.radio.round + 1 } });
    })
    .catch(() => undefined)
    .finally(() => (radioLoading = false));
}


export const usePlayer = create<PlayerState>()(
  persist(
    (set, get) => ({
      sleep: { until: null, endOfTrack: false },
      setSleep: (v) => {
        if (sleepTimer) clearTimeout(sleepTimer);
        sleepTimer = null;
        cancelSleepFade();
        if (v === null) return set({ sleep: { until: null, endOfTrack: false } });
        if (v === "track") return set({ sleep: { until: null, endOfTrack: true } });
        const total = v * 60_000;
        const fade = Math.min(15_000, total / 2);
        const until = Date.now() + total;
        // Fade out over the last seconds instead of cutting the music off.
        sleepTimer = setTimeout(() => {
          sleepTimer = null;
          const base = get().volume;
          const steps = 30;
          let i = 0;
          sleepFade = { base, timer: setInterval(() => {
            i++;
            const v2 = base * (1 - i / steps);
            getEngine()?.setVolume(v2);
            embeds.setVolume(v2);
            if (i < steps) return;
            const done = sleepFade!;
            sleepFade = null;
            clearInterval(done.timer);
            get().pause(); // pause first, then restore the volume for next time (no blip)
            getEngine()?.setVolume(done.base);
            embeds.setVolume(done.base);
            set({ sleep: { until: null, endOfTrack: false } });
            toast.info("Sleep timer: playback paused. Good night!");
          }, fade / steps) };
        }, total - fade);
        set({ sleep: { until, endOfTrack: false } });
      },
      queue: [], index: 0, unshuffled: null, shuffle: false, repeat: "off", status: "idle", position: 0, duration: 0, buffered: 0,
      volume: 0.8, muted: false, rate: 1, crossfade: 0, eqPreset: "flat", eqGains: EQ_PRESETS.flat!.gains, normalize: false,
      gapless: true, bass: 0, balance: 0, mono: false,
      autoplayRadio: true, privateSession: false, context: null, radio: null, panel: null, sessionHistory: [], error: null, loggedIn: false,

      playTracks: (tracks, start = 0, context = null) => {
        if (!tracks.length) return;
        flushListen();
        // Sources that may not share a session (SoundCloud's API terms) play on their own: starting
        // a SoundCloud song keeps the list's SoundCloud songs, starting anything else leaves them out.
        const session = sessionFor(tracks, Math.max(0, Math.min(start, tracks.length - 1)));
        if (session.left > 0) {
          const sc = tracks[start]?.source === "soundcloud";
          toast.info(sc ? "SoundCloud songs play in a session of their own, so the other songs in this list were left out." : `${session.left} SoundCloud song${session.left === 1 ? "" : "s"} left out: SoundCloud plays in a session of its own.`);
        }
        let queue = session.items.map((t) => ({ ...t, key: newKey() }));
        let index = session.index;
        let unshuffled: PlayerTrack[] | null = null;
        if (get().shuffle) {
          const first = queue[index]!;
          unshuffled = queue;
          queue = [first, ...smartShuffle(queue.filter((_, i) => i !== index), (t) => (t.artistId ?? t.artist).toLowerCase())];
          index = 0;
        }
        set({ queue, index, unshuffled, context, radio: null });
        void loadCurrent();
      },
      playDTOs: (tracks, start, context) => get().playTracks(tracks.map(fromDTO), start, context),

      toggle: () => {
        const e = getEngine();
        if (!e) return;
        const s = get();
        if (!s.queue.length) return;
        const cur = s.queue[s.index];
        if (isExternal(cur) && embeds.provider === cur.source && s.status !== "error") {
          if (s.status === "playing") embeds.pause(); else embeds.play();
          return;
        }
        if (s.status === "idle" || isExternal(cur) || (s.status === "error" && cur)) void loadCurrent({ startAt: s.position > 1 ? s.position : 0 });
        else e.toggle();
      },
      play: () => { const s = get(); if (s.status === "playing") return; s.toggle(); },
      pause: () => { if (isExternal(get().queue[get().index])) embeds.pause(); else getEngine()?.pause(); },

      next: (opts = {}) => {
        const s = get();
        flushListen(opts.auto === true);
        if (opts.auto && s.sleep.endOfTrack) {
          get().setSleep(null);
          get().pause();
          toast.info("Sleep timer: paused at the end of the track. Good night!");
          return;
        }
        if (s.index < s.queue.length - 1) {
          set({ index: s.index + 1 });
          void loadCurrent({ crossfade: opts.crossfade });
        } else if (s.repeat === "all" && s.queue.length) {
          set({ index: 0 });
          void loadCurrent({ crossfade: opts.crossfade });
        } else if (opts.auto && s.autoplayRadio && s.queue[s.index]?.source === "catalog") {
          const last = s.queue[s.index]!;
          void get().startRadio({ type: "track", id: last.id, label: `${last.title} Radio` }).then(() => undefined);
        } else if (opts.auto && s.autoplayRadio && s.queue[s.index]?.source === "youtube" && s.queue[s.index]?.externalId) {
          // Keep going with more from the artist, the song's genre and the visitor's top songs.
          const last = s.queue[s.index]!;
          void get().startRadio({ type: "world-ytsong", id: last.externalId!, label: `${last.title} Radio` }).then(() => undefined);
        } else if (opts.auto && s.autoplayRadio && s.queue[s.index]?.source === "audius" && s.queue[s.index]?.externalId) {
          // Keep the music going with similar tracks from the world catalog.
          const last = s.queue[s.index]!;
          void get().startRadio({ type: "world-track", id: last.externalId!, label: `${last.title} Radio` }).then(() => undefined);
        } else if (opts.auto && s.autoplayRadio && s.queue[s.index]?.source === "soundcloud" && s.queue[s.index]?.externalId && soundCloudSearchOn) {
          // More from SoundCloud: tracks it relates to this one, in a SoundCloud-only session.
          const last = s.queue[s.index]!;
          const urn = soundCloudUrnFromWidgetTrack(last.externalId!);
          if (urn) void get().startRadio({ type: "soundcloud", id: urn, label: `${last.title} Radio` }).then(() => undefined);
        } else if (!opts.auto && s.queue.length) {
          // Manual next at the end: stop at the end of the queue.
          get().pause();
          get().seek(0);
        }
      },

      previous: () => {
        const s = get();
        if (s.position > 3 || s.index === 0) { get().seek(0); return; }
        flushListen();
        set({ index: s.index - 1 });
        void loadCurrent();
      },

      seek: (sec) => {
        if (isExternal(get().queue[get().index])) embeds.seek(sec);
        else getEngine()?.seek(sec);
        listened.lastPos = sec;
        set({ position: sec });
      },

      jumpTo: (i) => {
        if (i < 0 || i >= get().queue.length) return;
        flushListen();
        set({ index: i });
        void loadCurrent();
      },

      addToQueue: (tracks, mode = "end") => {
        const s = get();
        const items = tracks.map((t) => ({ ...t, key: newKey() }));
        if (!s.queue.length) { get().playTracks(items, 0, { type: "queue", label: "Queue" }); return true; }
        if (!canJoinQueue(new Set(s.queue.map((q) => q.source)), items.map((t) => t.source))) {
          toast.info(items.some((t) => t.source === "soundcloud")
            ? "SoundCloud songs can't join a queue with other sources (SoundCloud's terms). Play it now to start a SoundCloud session."
            : "This queue is a SoundCloud session, which can't mix in other sources. Play the song now to start a new queue.");
          return false;
        }
        const queue = [...s.queue];
        if (mode === "next") queue.splice(s.index + 1, 0, ...items);
        else queue.push(...items);
        set({ queue, unshuffled: s.unshuffled ? [...s.unshuffled, ...items] : null });
        return true;
      },

      removeAt: (i) => {
        const s = get();
        if (i === s.index || i < 0 || i >= s.queue.length) return;
        const removed = s.queue[i]!;
        set({ queue: s.queue.filter((_, j) => j !== i), index: i < s.index ? s.index - 1 : s.index, unshuffled: s.unshuffled?.filter((t) => t.key !== removed.key) ?? null });
      },

      move: (from, to) => {
        const s = get();
        if (from === to || from < 0 || to < 0 || from >= s.queue.length || to >= s.queue.length) return;
        const queue = [...s.queue];
        const [item] = queue.splice(from, 1);
        queue.splice(to, 0, item!);
        const currentKey = s.queue[s.index]!.key;
        set({ queue, index: queue.findIndex((q) => q.key === currentKey) });
      },

      clearUpcoming: () => {
        const s = get();
        set({ queue: s.queue.slice(0, s.index + 1), radio: null, unshuffled: null });
      },

      setVolume: (v) => { getEngine()?.setVolume(v); embeds.setVolume(v); embeds.setMuted(v === 0 ? get().muted : false); set({ volume: v, muted: v === 0 ? get().muted : false }); getEngine()?.setMuted(v === 0 ? get().muted : false); },
      toggleMute: () => { const m = !get().muted; getEngine()?.setMuted(m); embeds.setMuted(m); set({ muted: m }); },

      toggleShuffle: () => {
        const s = get();
        const current = s.queue[s.index];
        if (!current) { set({ shuffle: !s.shuffle }); return; }
        if (!s.shuffle) {
          // Smart shuffle: random, but the same artist doesn't come up twice in a row.
          const rest = smartShuffle(s.queue.filter((_, i) => i !== s.index), (t) => (t.artistId ?? t.artist).toLowerCase());
          set({ shuffle: true, unshuffled: s.queue, queue: [...s.queue.slice(0, 0), current, ...rest], index: 0 });
        } else {
          const base = s.unshuffled ?? s.queue;
          const idx = base.findIndex((t) => t.key === current.key);
          set({ shuffle: false, queue: base, index: idx >= 0 ? idx : 0, unshuffled: null });
        }
      },

      cycleRepeat: () => set({ repeat: get().repeat === "off" ? "all" : get().repeat === "all" ? "one" : "off" }),
      setRate: (r) => { getEngine()?.setRate(r); set({ rate: r }); },
      setCrossfade: (sec) => { getEngine()?.setCrossfade(sec); set({ crossfade: sec }); },
      setEq: (preset, gains) => {
        const g = gains ?? EQ_PRESETS[preset]?.gains ?? EQ_PRESETS.flat!.gains;
        getEngine()?.setEq(g);
        set({ eqPreset: preset, eqGains: g });
      },
      setNormalize: (on) => { getEngine()?.setNormalize(on); set({ normalize: on }); },
      setBass: (db) => { getEngine()?.setBass(db); set({ bass: db }); },
      setBalance: (pan) => { getEngine()?.setBalance(pan); set({ balance: pan }); },
      setMono: (on) => { getEngine()?.setMono(on); set({ mono: on }); },
      setPanel: (panel) => set({ panel: get().panel === panel ? null : panel }),

      startRadio: async (seed) => {
        try {
          const current = get().queue[get().index];
          const items = await radioRound(seed, 0, seed.type === "track" ? [seed.id] : seed.type === "world-track" ? [`audius:${seed.id}`] : seed.type === "world-ytsong" ? [`youtube:${seed.id}`] : seed.type === "soundcloud" && current ? [current.id] : []);
          if (!items.length) { toast.info("No tracks found for this station yet."); return; }
          get().playTracks(items, 0, { type: "radio", id: seed.id, label: seed.label, href: seed.type === "soundcloud" ? "/soundcloud" : seed.type.startsWith("world-") ? "/world" : "/radio" });
          set({ radio: { ...seed, round: 0 } });
        } catch (e) {
          toast.error(e);
        }
      },

      applySettings: (st, loggedIn) => {
        const e = getEngine();
        const patch: Partial<PlayerState> = { loggedIn };
        if (st.crossfadeSec !== undefined) { patch.crossfade = st.crossfadeSec; e?.setCrossfade(st.crossfadeSec); }
        if (st.eqGains) { patch.eqGains = st.eqGains; patch.eqPreset = st.eqPreset ?? "custom"; e?.setEq(st.eqGains); }
        if (st.normalize !== undefined) { patch.normalize = st.normalize; e?.setNormalize(st.normalize); }
        if (st.gapless !== undefined) patch.gapless = st.gapless;
        if (st.autoplayRadio !== undefined) patch.autoplayRadio = st.autoplayRadio;
        if (st.privateSession !== undefined) patch.privateSession = st.privateSession;
        if (st.defaultSpeed !== undefined && get().rate === 1) { patch.rate = st.defaultSpeed; e?.setRate(st.defaultSpeed); }
        set(patch);
      },
    }),
    {
      name: "openfy-player",
      version: 1,
      partialize: (s) => ({
        // Local files can't be restored (object URLs die with the page) — persist catalog and external entries.
        queue: s.queue.filter((t) => t.source !== "local").slice(0, 500),
        index: Math.max(0, s.queue.filter((t, i) => t.source !== "local" && i <= s.index).length - 1),
        position: s.position, volume: s.volume, muted: s.muted, shuffle: s.shuffle, repeat: s.repeat, rate: s.rate,
        crossfade: s.crossfade, eqPreset: s.eqPreset, eqGains: s.eqGains, normalize: s.normalize, context: s.context, panel: s.panel,
        bass: s.bass, balance: s.balance, mono: s.mono,
      }),
    },
  ),
);

export const currentTrack = (s: PlayerState) => s.queue[s.index] ?? null;

/** Before unload: report the in-progress listen. */
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    const s = usePlayer.getState();
    const t = s.queue.find((q) => q.key === listened.key);
    if (!t || !s.loggedIn || s.privateSession || listened.ms < 5000) return;
    if ((t.source === "audius" || t.source === "youtube") && t.externalId) {
      const body = JSON.stringify({ provider: t.source, id: t.externalId, msPlayed: Math.round(listened.ms), completed: false, skipped: false, source: "unknown" });
      navigator.sendBeacon?.("/api/v1/world/plays", new Blob([body], { type: "application/json" }));
      return;
    }
    if (t.source !== "catalog") return;
    const body = JSON.stringify({ trackId: t.id, msPlayed: Math.round(listened.ms), completed: false, skipped: false, source: "unknown" });
    navigator.sendBeacon?.("/api/v1/plays", new Blob([body], { type: "application/json" }));
  });
}
