// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy audio engine.
//
//   deck A <audio> ─┐                                         ┌─► destination
//                   ├─► deckGain ─► EQ (10× biquad) ─► comp? ─► master ─► analyser
//   deck B <audio> ─┘
//
// Two decks enable real crossfades between tracks. The Web Audio graph is created lazily on the
// first user gesture (browser autoplay policy). Without Web Audio, it falls back to plain
// HTMLAudioElement volume control (no EQ / visualizer).

export const EQ_BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_PRESETS: Record<string, { label: string; gains: number[] }> = {
  flat: { label: "Flat", gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  bass: { label: "Bass boost", gains: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0] },
  treble: { label: "Treble boost", gains: [0, 0, 0, 0, 0, 1, 2, 4, 5, 6] },
  vocal: { label: "Vocal", gains: [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1] },
  electronic: { label: "Electronic", gains: [5, 4, 1, 0, -2, 1, 0, 2, 4, 5] },
  lofi: { label: "Lo-fi warmth", gains: [3, 3, 2, 1, 0, -1, -2, -3, -5, -7] },
  acoustic: { label: "Acoustic", gains: [3, 2, 1, 1, 2, 2, 3, 3, 2, 1] },
  night: { label: "Night (quiet listening)", gains: [4, 3, 1, 0, -1, -1, 0, 1, 2, 3] },
};

export type EngineState = "idle" | "loading" | "playing" | "paused" | "ended" | "error";

export interface EngineEventMap {
  time: { current: number; duration: number; buffered: number };
  state: EngineState;
  ended: void;
  nearEnd: { remaining: number };
  error: { message: string; code?: number };
}

type Listener<T> = (payload: T) => void;

interface Deck {
  el: HTMLAudioElement;
  source?: MediaElementAudioSourceNode;
  gain?: GainNode;
}

export interface LoadOptions {
  autoplay?: boolean;
  startAt?: number;
  /** Fade from the current track into this one using the configured crossfade length. */
  crossfade?: boolean;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private decks: [Deck, Deck];
  private active = 0;
  private filters: BiquadFilterNode[] = [];
  private compressor: DynamicsCompressorNode | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private monoNode: GainNode | null = null;
  private panner: StereoPannerNode | null = null;
  private eqInput: GainNode | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private listeners = new Map<keyof EngineEventMap, Set<Listener<unknown>>>();
  private nearEndFired = false;
  private fadeTimer: ReturnType<typeof setTimeout> | null = null;

  private _volume = 0.8;
  private _muted = false;
  private _rate = 1;
  private _crossfade = 0;
  private _eq: number[] = new Array(EQ_BANDS.length).fill(0);
  private _normalize = false;
  private _bass = 0;
  private _balance = 0;
  private _mono = false;
  /** Source loaded on the idle deck for a gapless start of the next track. */
  private preloadedSrc: string | null = null;
  private _state: EngineState = "idle";

  constructor() {
    if (typeof window === "undefined") throw new Error("AudioEngine is browser-only");
    this.decks = [this.makeDeck(), this.makeDeck()];
  }

  // ── public API ────────────────────────────────────────────────
  get state() { return this._state; }
  get currentTime() { return this.el.currentTime || 0; }
  get duration() { const d = this.el.duration; return Number.isFinite(d) ? d : 0; }
  get volume() { return this._volume; }
  get hasWebAudio() { return this.ctx !== null; }

  on<K extends keyof EngineEventMap>(event: K, fn: Listener<EngineEventMap[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) this.listeners.set(event, (set = new Set()));
    set.add(fn as Listener<unknown>);
    return () => set!.delete(fn as Listener<unknown>);
  }

  canPlay(mime: string): boolean {
    return this.el.canPlayType(mime) !== "";
  }

  async load(src: string, opts: LoadOptions = {}) {
    const fade = opts.crossfade && this._crossfade > 0 && !this.el.paused && this.el.src !== "";
    this.nearEndFired = false;
    if (fade) {
      await this.crossfadeTo(src, opts.startAt ?? 0);
      return;
    }
    this.cancelFade();
    if (this.preloadedSrc === src && !opts.startAt) {
      await this.startPreloaded(opts.autoplay !== false);
      return;
    }
    this.preloadedSrc = null;
    const deck = this.decks[this.active]!;
    const other = this.decks[1 - this.active]!;
    other.el.pause();
    if (other.gain) other.gain.gain.value = 0;
    if (deck.gain && this.ctx) deck.gain.gain.setValueAtTime(1, this.ctx.currentTime);
    else deck.el.volume = this.elementVolume();
    deck.el.src = src;
    deck.el.playbackRate = this._rate;
    if (opts.startAt) deck.el.currentTime = opts.startAt;
    this.setState("loading");
    if (opts.autoplay !== false) await this.play();
  }

  async play() {
    this.ensureGraph();
    if (this.ctx?.state === "suspended") await this.ctx.resume().catch(() => undefined);
    if (!this.el.src) return;
    try {
      await this.el.play();
    } catch (e) {
      const err = e as DOMException;
      if (err.name === "AbortError") return; // superseded by another load
      this.setState("error");
      this.emit("error", { message: err.name === "NotAllowedError" ? "Playback was blocked by the browser. Click play to start." : err.message });
    }
  }

  pause() {
    this.cancelFade();
    for (const d of this.decks) d.el.pause();
  }

  toggle() { if (this.el.paused) void this.play(); else this.pause(); }

  stop() {
    this.preloadedSrc = null;
    this.pause();
    for (const d of this.decks) { d.el.removeAttribute("src"); d.el.load(); }
    this.setState("idle");
  }

  seek(seconds: number) {
    const d = this.duration;
    this.el.currentTime = Math.max(0, d ? Math.min(seconds, d - 0.05) : seconds);
    this.nearEndFired = false;
  }

  setVolume(v: number) {
    this._volume = Math.max(0, Math.min(1, v));
    this.applyVolume();
  }

  setMuted(m: boolean) {
    this._muted = m;
    this.applyVolume();
  }

  setRate(rate: number) {
    this._rate = Math.max(0.5, Math.min(2, rate));
    for (const d of this.decks) {
      d.el.playbackRate = this._rate;
      d.el.preservesPitch = true;
    }
  }

  setCrossfade(seconds: number) { this._crossfade = Math.max(0, Math.min(12, seconds)); }

  setEq(gains: number[]) {
    this._eq = EQ_BANDS.map((_, i) => Math.max(-12, Math.min(12, gains[i] ?? 0)));
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.filters.forEach((f, i) => f.gain.setTargetAtTime(this._eq[i]!, t, 0.03));
  }

  /**
   * Loads the next track on the idle deck (without playing it) so it can start the moment the
   * current one ends — no network wait between songs. Ignored during a crossfade.
   */
  preload(src: string) {
    if (this.fadeTimer || this.preloadedSrc === src) return;
    const other = this.decks[1 - this.active]!;
    other.el.pause();
    if (other.gain) other.gain.gain.value = 0;
    else other.el.volume = 0;
    other.el.src = src;
    other.el.playbackRate = this._rate;
    this.preloadedSrc = src;
  }

  /** Low-shelf bass boost in dB (0–12), on top of the equalizer. */
  setBass(db: number) {
    this._bass = Math.max(0, Math.min(12, db));
    if (this.bassFilter && this.ctx) this.bassFilter.gain.setTargetAtTime(this._bass, this.ctx.currentTime, 0.05);
  }

  /** Stereo balance from −1 (left) to 1 (right). */
  setBalance(pan: number) {
    this._balance = Math.max(-1, Math.min(1, pan));
    if (this.panner && this.ctx) this.panner.pan.setTargetAtTime(this._balance, this.ctx.currentTime, 0.05);
  }

  /** Mixes both channels into one (for single earbuds or hearing in one ear). */
  setMono(on: boolean) {
    this._mono = on;
    this.rewireOutput();
  }

  setNormalize(on: boolean) {
    this._normalize = on;
    this.rewireDynamics();
  }

  /** Fills `out` with frequency data (0..255). Returns false when no analyser is available. */
  getFrequencyData(out: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser) return false;
    this.analyser.getByteFrequencyData(out);
    return true;
  }

  getWaveformData(out: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser) return false;
    this.analyser.getByteTimeDomainData(out);
    return true;
  }

  get analyserBins() { return this.analyser?.frequencyBinCount ?? 1024; }

  // ── internals ─────────────────────────────────────────────────
  private get el() { return this.decks[this.active]!.el; }

  private makeDeck(): Deck {
    const el = new Audio();
    el.preload = "auto";
    el.crossOrigin = "anonymous";
    el.preservesPitch = true;
    const isActive = () => this.decks?.[this.active]?.el === el;
    el.addEventListener("timeupdate", () => { if (isActive()) this.onTime(); });
    el.addEventListener("durationchange", () => { if (isActive()) this.onTime(); });
    el.addEventListener("progress", () => { if (isActive()) this.onTime(); });
    el.addEventListener("playing", () => { if (isActive()) this.setState("playing"); });
    el.addEventListener("pause", () => { if (isActive() && !el.ended) this.setState("paused"); });
    el.addEventListener("waiting", () => { if (isActive()) this.setState("loading"); });
    el.addEventListener("ended", () => {
      if (!isActive()) return;
      this.setState("ended");
      this.emit("ended", undefined);
    });
    el.addEventListener("error", () => {
      if (!isActive() || !el.getAttribute("src")) return;
      const code = el.error?.code;
      const msg = code === 4 ? "This audio format isn't supported by your browser." : code === 2 ? "Network error while loading audio." : "Could not play this track.";
      this.setState("error");
      this.emit("error", { message: msg, code });
    });
    return { el };
  }

  private ensureGraph() {
    if (this.ctx) return;
    const Ctor: typeof AudioContext | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      const ctx = new Ctor({ latencyHint: "playback" });
      this.eqInput = ctx.createGain();
      this.filters = EQ_BANDS.map((freq, i) => {
        const f = ctx.createBiquadFilter();
        f.type = i === 0 ? "lowshelf" : i === EQ_BANDS.length - 1 ? "highshelf" : "peaking";
        f.frequency.value = freq;
        f.Q.value = 1.1;
        f.gain.value = this._eq[i] ?? 0;
        return f;
      });
      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -24;
      this.compressor.knee.value = 24;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.01;
      this.compressor.release.value = 0.25;
      this.master = ctx.createGain();
      this.bassFilter = ctx.createBiquadFilter();
      this.bassFilter.type = "lowshelf";
      this.bassFilter.frequency.value = 110;
      this.bassFilter.gain.value = this._bass;
      this.monoNode = ctx.createGain();
      this.monoNode.channelCount = 1;
      this.monoNode.channelCountMode = "explicit";
      this.monoNode.channelInterpretation = "speakers";
      this.panner = ctx.createStereoPanner();
      this.panner.pan.value = this._balance;
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.82;
      let node: AudioNode = this.eqInput;
      node.connect(this.bassFilter);
      node = this.bassFilter;
      for (const f of this.filters) { node.connect(f); node = f; }
      this.ctx = ctx;
      this.rewireDynamics();
      this.rewireOutput();
      this.panner.connect(this.analyser);
      this.analyser.connect(ctx.destination);
      this.decks.forEach((d, i) => {
        d.source = ctx.createMediaElementSource(d.el);
        d.gain = ctx.createGain();
        d.gain.gain.value = i === this.active ? 1 : 0;
        d.source.connect(d.gain).connect(this.eqInput!);
        d.el.volume = 1;
      });
      this.applyVolume();
    } catch {
      this.ctx = null; // fall back to element volume
    }
  }

  private rewireDynamics() {
    if (!this.ctx || !this.master || !this.compressor) return;
    const last = this.filters[this.filters.length - 1]!;
    last.disconnect();
    this.compressor.disconnect();
    if (this._normalize) { last.connect(this.compressor); this.compressor.connect(this.master); }
    else last.connect(this.master);
  }

  private rewireOutput() {
    if (!this.ctx || !this.master || !this.monoNode || !this.panner) return;
    this.master.disconnect();
    this.monoNode.disconnect();
    if (this._mono) { this.master.connect(this.monoNode); this.monoNode.connect(this.panner); }
    else this.master.connect(this.panner);
  }

  /** Starts the deck prepared by `preload()`. */
  private async startPreloaded(autoplay: boolean) {
    const prev = this.decks[this.active]!;
    this.active = 1 - this.active;
    const deck = this.decks[this.active]!;
    this.preloadedSrc = null;
    if (deck.gain && this.ctx) deck.gain.gain.setValueAtTime(1, this.ctx.currentTime);
    else deck.el.volume = this.elementVolume();
    if (prev.gain) prev.gain.gain.value = 0;
    prev.el.pause();
    prev.el.removeAttribute("src");
    prev.el.load();
    if (deck.el.currentTime) deck.el.currentTime = 0;
    this.setState(deck.el.readyState >= 3 ? "paused" : "loading");
    if (autoplay) await this.play();
  }

  private elementVolume() { return this._muted ? 0 : this._volume * this._volume; }

  private applyVolume() {
    const v = this.elementVolume(); // perceptual (squared) curve
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    else for (const d of this.decks) d.el.volume = d === this.decks[this.active] ? v : d.el.volume;
  }

  private async crossfadeTo(src: string, startAt: number) {
    this.cancelFade();
    const from = this.decks[this.active]!;
    const toIdx = 1 - this.active;
    const to = this.decks[toIdx]!;
    const remaining = Math.max(0.5, this.duration - this.currentTime);
    const len = Math.min(this._crossfade, remaining);
    if (this.preloadedSrc !== src) to.el.src = src; // already loading on that deck otherwise
    this.preloadedSrc = null;
    to.el.playbackRate = this._rate;
    if (startAt) to.el.currentTime = startAt;
    this.active = toIdx; // new deck drives UI state from now on
    if (this.ctx && from.gain && to.gain) {
      const t = this.ctx.currentTime;
      to.gain.gain.cancelScheduledValues(t);
      to.gain.gain.setValueAtTime(0, t);
      to.gain.gain.linearRampToValueAtTime(1, t + len);
      from.gain.gain.cancelScheduledValues(t);
      from.gain.gain.setValueAtTime(from.gain.gain.value, t);
      from.gain.gain.linearRampToValueAtTime(0, t + len);
    } else {
      // Element-volume fallback
      const steps = 20, v = this.elementVolume();
      to.el.volume = 0;
      let i = 0;
      const tick = () => {
        i++;
        to.el.volume = v * (i / steps);
        from.el.volume = v * (1 - i / steps);
        if (i < steps) this.fadeTimer = setTimeout(tick, (len * 1000) / steps);
      };
      tick();
    }
    this.setState("loading");
    await this.play();
    this.fadeTimer = setTimeout(() => {
      from.el.pause();
      from.el.removeAttribute("src");
      from.el.load();
      this.fadeTimer = null;
    }, len * 1000 + 100);
  }

  private cancelFade() {
    if (!this.fadeTimer) return;
    clearTimeout(this.fadeTimer);
    this.fadeTimer = null;
    const other = this.decks[1 - this.active]!;
    other.el.pause();
    if (other.gain) other.gain.gain.value = 0;
    const cur = this.decks[this.active]!;
    if (cur.gain && this.ctx) { cur.gain.gain.cancelScheduledValues(this.ctx.currentTime); cur.gain.gain.value = 1; }
    else cur.el.volume = this.elementVolume();
  }

  private onTime() {
    const el = this.el;
    let buffered = 0;
    try { if (el.buffered.length) buffered = el.buffered.end(el.buffered.length - 1); } catch { /* ignore */ }
    const current = el.currentTime || 0, duration = this.duration;
    this.emit("time", { current, duration, buffered });
    if (this._crossfade > 0 && duration > this._crossfade * 2 && !this.nearEndFired && !el.paused && duration - current <= this._crossfade) {
      this.nearEndFired = true;
      this.emit("nearEnd", { remaining: duration - current });
    }
  }

  private setState(s: EngineState) {
    if (this._state === s) return;
    this._state = s;
    this.emit("state", s);
  }

  private emit<K extends keyof EngineEventMap>(event: K, payload: EngineEventMap[K]) {
    this.listeners.get(event)?.forEach((fn) => fn(payload));
  }
}
