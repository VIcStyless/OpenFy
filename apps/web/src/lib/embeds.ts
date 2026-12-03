// SPDX-License-Identifier: AGPL-3.0-only
// Drives the official YouTube IFrame Player and SoundCloud Widget for external items, with the
// same small surface the player store uses for the audio engine. The players stay visible
// (see components/embed-dock.tsx) as both providers' terms require; their audio is cross-origin,
// so OpenFy's EQ, crossfade, normalization and visualizer can't apply to it.
"use client";

import type { EngineState } from "@openfy/audio-engine";
import type { EmbedProvider as ExternalProvider } from "@openfy/shared";

interface Handlers {
  time: (current: number, duration: number) => void;
  state: (s: EngineState) => void;
  ended: () => void;
  error: (message: string) => void;
}

/* Minimal typings for the two provider APIs. */
interface YTPlayer {
  loadVideoById(o: { videoId: string; startSeconds?: number }): void;
  /** Player module control (IFrame API); used to turn YouTube's captions off — OpenFy shows the lyrics. */
  unloadModule?(name: string): void;
  cueVideoById(o: { videoId: string; startSeconds?: number }): void;
  playVideo(): void; pauseVideo(): void; stopVideo(): void;
  seekTo(s: number, allowSeekAhead: boolean): void;
  setVolume(v: number): void; mute(): void; unMute(): void;
  getCurrentTime(): number; getDuration(): number;
}
interface YTNamespace { Player: new (el: HTMLElement, opts: unknown) => YTPlayer }
interface SCWidget {
  bind(ev: string, cb: (e?: { currentPosition?: number }) => void): void;
  load(url: string, opts: Record<string, unknown>): void;
  play(): void; pause(): void; seekTo(ms: number): void; setVolume(v: number): void;
  getDuration(cb: (ms: number) => void): void;
}
interface SCNamespace { Widget: ((el: HTMLIFrameElement) => SCWidget) & { Events: Record<string, string> } }
declare global {
  interface Window { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void; SC?: SCNamespace }
}

const scripts = new Map<string, Promise<void>>();
function loadScript(src: string): Promise<void> {
  if (!scripts.has(src)) {
    scripts.set(src, new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { scripts.delete(src); reject(new Error("Couldn't load the player. Check your connection or content blocker.")); };
      document.head.appendChild(s);
    }));
  }
  return scripts.get(src)!;
}

function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT!); };
    loadScript("https://www.youtube.com/iframe_api").catch(reject);
  });
}

const YT_ERRORS: Record<number, string> = {
  2: "That YouTube link is invalid.",
  5: "YouTube couldn't play this video in the browser.",
  100: "This YouTube video was removed or is private.",
  101: "The owner of this video doesn't allow playback on other sites.",
  150: "The owner of this video doesn't allow playback on other sites.",
};

const SC_PARAMS = { auto_play: true, visual: false, show_artwork: true, hide_related: true, show_comments: false, show_reposts: false, show_teaser: false, buying: false, sharing: false, download: false };

class EmbedController {
  provider: ExternalProvider | null = null;
  private handlers: Handlers | null = null;
  private hosts: { youtube: HTMLElement; soundcloud: HTMLElement } | null = null;
  private hostsReady: Promise<void>;
  private resolveHosts!: () => void;
  /** Set once the player is ready: before onReady its methods (pauseVideo, seekTo…) don't exist yet. */
  private yt: YTPlayer | null = null;
  /** What was asked of YouTube before its player was ready; applied in onReady. */
  private ytPending: { pause?: boolean; play?: boolean; seek?: number } = {};
  private ytReady: Promise<void> | null = null;
  private sc: SCWidget | null = null;
  private scReady: Promise<void> | null = null;
  private scDuration = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private volume = 0.8;
  private muted = false;
  /** Incremented per load so late events from a previous item are ignored. */
  private seq = 0;

  constructor() {
    this.hostsReady = new Promise((r) => (this.resolveHosts = r));
  }

  on(h: Handlers) { this.handlers = h; }

  /** Called by the dock once its containers are in the DOM. */
  attach(youtube: HTMLElement, soundcloud: HTMLElement) {
    this.hosts = { youtube, soundcloud };
    this.resolveHosts();
  }

  async load(provider: ExternalProvider, externalId: string, opts: { autoplay: boolean; startAt?: number; volume: number; muted: boolean }) {
    const seq = ++this.seq;
    this.volume = opts.volume;
    this.muted = opts.muted;
    if (this.provider && this.provider !== provider) this.pauseProvider(this.provider);
    this.provider = provider;
    if (provider === "youtube") this.ytPending = {}; // earlier requests were about the previous item
    this.handlers?.state("loading");
    try {
      await this.hostsReady;
      if (provider === "youtube") await this.loadYouTube(externalId, opts, seq);
      else await this.loadSoundCloud(externalId, opts, seq);
    } catch (e) {
      if (seq === this.seq) this.handlers?.error((e as Error).message);
    }
  }

  private async loadYouTube(videoId: string, opts: { autoplay: boolean; startAt?: number }, seq: number) {
    if (!this.ytReady) {
      this.ytReady = this.createYouTube(videoId, opts);
      await this.ytReady;
      return;
    }
    await this.ytReady;
    if (seq !== this.seq || !this.yt) return;
    const o = { videoId, startSeconds: opts.startAt ?? 0 };
    if (opts.autoplay) this.yt.loadVideoById(o);
    else { this.yt.cueVideoById(o); this.handlers?.state("paused"); }
    this.applyVolume();
  }

  private async createYouTube(videoId: string, opts: { autoplay: boolean; startAt?: number }) {
    try {
      const YT = await loadYouTubeApi();
      const mount = document.createElement("div");
      this.hosts!.youtube.replaceChildren(mount);
      await new Promise<void>((ready) => {
        new YT.Player(mount, {
          host: "https://www.youtube-nocookie.com",
          width: "100%", height: "100%", videoId,
          // OpenFy's player bar controls playback: YouTube's own controls, keyboard shortcuts,
          // annotations and captions are off (documented player parameters and modules; OpenFy
          // shows synced lyrics itself). The video itself stays visible and uncovered.
          playerVars: { autoplay: opts.autoplay ? 1 : 0, playsinline: 1, rel: 0, controls: 0, disablekb: 1, iv_load_policy: 3, cc_load_policy: 0, start: Math.floor(opts.startAt ?? 0) },
          events: {
            onReady: (e: { target: YTPlayer }) => {
              const player = e.target;
              this.yt = player;
              this.applyVolume();
              const pending = this.ytPending;
              this.ytPending = {};
              if (pending.seek !== undefined) player.seekTo(pending.seek, true);
              if (this.provider !== "youtube" || pending.pause) {
                // Stopped, switched to another source or paused while loading: autoplay mustn't start it.
                player.pauseVideo();
                if (this.provider === "youtube") this.handlers?.state("paused");
              } else if (pending.play) player.playVideo();
              else if (!opts.autoplay) this.handlers?.state("paused");
              ready();
            },
            onStateChange: (e: { data: number }) => this.onYouTubeState(e.data),
            onError: (e: { data: number }) => this.provider === "youtube" && this.handlers?.error(YT_ERRORS[e.data] ?? "YouTube couldn't play this video."),
          },
        });
      });
    } catch (e) {
      this.ytReady = null; // allow a retry
      this.ytPending = {};
      throw e;
    }
  }

  /** YouTube may turn captions on by itself (account or browser language): OpenFy shows the lyrics instead. */
  private captionsOff() {
    try { this.yt?.unloadModule?.("captions"); this.yt?.unloadModule?.("cc"); } catch { /* not available in this player version */ }
  }

  private onYouTubeState(s: number) {
    if (this.provider !== "youtube") {
      // Started by itself after OpenFy switched to another source (a late autoplay): only one source plays.
      if (s === 1) this.yt?.pauseVideo();
      return;
    }
    if (s === 1) this.captionsOff();
    if (s === 1) { this.handlers?.state("playing"); this.startTimer(); }
    else if (s === 2) { this.handlers?.state("paused"); this.tick(); }
    else if (s === 3) this.handlers?.state("loading");
    else if (s === 0) { this.stopTimer(); this.handlers?.state("ended"); this.handlers?.ended(); }
  }

  private async loadSoundCloud(trackUrl: string, opts: { autoplay: boolean }, seq: number) {
    const params = { ...SC_PARAMS, auto_play: opts.autoplay };
    if (!this.scReady) {
      this.scReady = this.createSoundCloud(trackUrl, params);
      await this.scReady;
      return;
    }
    await this.scReady;
    if (seq !== this.seq || !this.sc) return;
    this.scDuration = 0;
    this.sc.load(trackUrl, { ...params, callback: () => { this.applyVolume(); this.refreshScDuration(); if (!opts.autoplay) this.handlers?.state("paused"); } });
  }

  private async createSoundCloud(trackUrl: string, params: typeof SC_PARAMS) {
    try {
      await loadScript("https://w.soundcloud.com/player/api.js");
      const iframe = document.createElement("iframe");
      iframe.title = "SoundCloud player";
      iframe.allow = "autoplay; encrypted-media";
      iframe.className = "h-full w-full border-0";
      iframe.src = `https://w.soundcloud.com/player/?${new URLSearchParams({ url: trackUrl, ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) })}`;
      this.hosts!.soundcloud.replaceChildren(iframe);
      const SC = window.SC!;
      const w = SC.Widget(iframe);
      const E = SC.Widget.Events;
      this.sc = w;
      const ready = new Promise<void>((r) => w.bind(E.READY!, () => { this.applyVolume(); this.refreshScDuration(); r(); }));
      // SoundCloud never plays alongside another source: a late autoplay after a switch is paused.
      w.bind(E.PLAY!, () => { if (this.provider === "soundcloud") { this.refreshScDuration(); this.handlers?.state("playing"); } else w.pause(); });
      w.bind(E.PAUSE!, () => this.provider === "soundcloud" && this.handlers?.state("paused"));
      w.bind(E.FINISH!, () => { if (this.provider === "soundcloud") { this.handlers?.state("ended"); this.handlers?.ended(); } });
      w.bind(E.PLAY_PROGRESS!, (e) => this.provider === "soundcloud" && this.handlers?.time((e?.currentPosition ?? 0) / 1000, this.scDuration));
      w.bind(E.ERROR!, () => this.provider === "soundcloud" && this.handlers?.error("SoundCloud couldn't play this track."));
      await ready;
    } catch (e) {
      this.scReady = null;
      throw e;
    }
  }

  private refreshScDuration() {
    this.sc?.getDuration((ms) => { this.scDuration = ms / 1000; });
  }

  private startTimer() {
    this.stopTimer();
    this.timer = setInterval(() => this.tick(), 250);
  }
  private stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  private tick() {
    if (this.provider === "youtube" && this.yt) this.handlers?.time(this.yt.getCurrentTime() || 0, this.yt.getDuration() || 0);
  }

  private applyVolume() {
    const v = Math.round((this.muted ? 0 : this.volume) * 100);
    if (this.yt && this.provider === "youtube") { this.yt.setVolume(v); if (this.muted) this.yt.mute(); else this.yt.unMute(); }
    if (this.sc && this.provider === "soundcloud") this.sc.setVolume(v);
  }

  private pauseProvider(p: ExternalProvider) {
    if (p === "youtube") {
      this.stopTimer();
      if (this.yt) this.yt.pauseVideo();
      else this.ytPending = { ...this.ytPending, pause: true, play: false };
    }
    else this.sc?.pause();
  }

  play() {
    if (this.provider === "youtube") {
      if (this.yt) this.yt.playVideo();
      else this.ytPending = { ...this.ytPending, play: true, pause: false };
    }
    else if (this.provider === "soundcloud") this.sc?.play();
  }
  pause() { if (this.provider) this.pauseProvider(this.provider); }
  seek(sec: number) {
    if (this.provider === "youtube") {
      if (this.yt) { this.yt.seekTo(sec, true); this.tick(); }
      else this.ytPending = { ...this.ytPending, seek: sec };
    }
    else if (this.provider === "soundcloud") this.sc?.seekTo(sec * 1000);
  }
  setVolume(v: number) { this.volume = v; this.applyVolume(); }
  setMuted(m: boolean) { this.muted = m; this.applyVolume(); }

  /** Stops external playback (switching back to OpenFy audio). */
  stop() {
    if (!this.provider) return;
    this.seq++;
    this.pauseProvider(this.provider);
    this.provider = null;
  }
}

export const embeds = new EmbedController();
