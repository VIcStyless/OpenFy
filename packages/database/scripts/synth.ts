// SPDX-License-Identifier: AGPL-3.0-only
// A tiny deterministic music synthesizer used to create OpenFy's original demo catalog.
// Every demo track is composed here from a seed, so the audio is an original work that the
// project dedicates to the public domain (CC0). No samples or third-party recordings are used.

export const SR = 44100;

export type Style = "lofi" | "synthwave" | "house" | "ambient" | "drum-and-bass" | "chillhop" | "techno" | "downtempo";

export interface SongSpec {
  seed: number;
  bpm: number;
  /** MIDI note of the tonic, e.g. 57 = A3 */
  root: number;
  minor: boolean;
  style: Style;
  bars: number;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

/** Degree-based progressions (0-indexed scale degrees). */
const PROGRESSIONS: Record<"minor" | "major", number[][]> = {
  minor: [[0, 5, 2, 6], [0, 3, 4, 0], [0, 5, 3, 4], [0, 6, 5, 6]],
  major: [[0, 4, 5, 3], [1, 4, 0, 5], [0, 5, 3, 4], [3, 4, 2, 5]],
};

class Buf {
  l: Float32Array;
  r: Float32Array;
  constructor(public length: number) {
    this.l = new Float32Array(length);
    this.r = new Float32Array(length);
  }
  add(i: number, v: number, pan = 0) {
    if (i < 0 || i >= this.length) return;
    const gl = Math.cos(((pan + 1) * Math.PI) / 4), gr = Math.sin(((pan + 1) * Math.PI) / 4);
    this.l[i]! += v * gl;
    this.r[i]! += v * gr;
  }
}

// ── Instruments ──────────────────────────────────────────────────
function kick(b: Buf, at: number, amp: number, punch = 1) {
  const len = Math.floor(SR * 0.45);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const f = 44 + 120 * punch * Math.exp(-i / (SR * 0.028));
    ph += (2 * Math.PI * f) / SR;
    const env = Math.exp(-i / (SR * 0.13));
    b.add(at + i, Math.sin(ph) * env * amp);
  }
}

function snare(b: Buf, at: number, amp: number, r: () => number, tail = 0.07) {
  const len = Math.floor(SR * 0.3);
  let lp = 0, ph = 0;
  for (let i = 0; i < len; i++) {
    const n = r() * 2 - 1;
    lp += 0.45 * (n - lp);
    const noise = n - lp; // crude highpass/band
    ph += (2 * Math.PI * 185) / SR;
    const v = noise * Math.exp(-i / (SR * tail)) * 0.7 + Math.sin(ph) * Math.exp(-i / (SR * 0.03)) * 0.5;
    b.add(at + i, v * amp, -0.05);
  }
}

function hat(b: Buf, at: number, amp: number, r: () => number, open = false, pan = 0.25) {
  const len = Math.floor(SR * (open ? 0.25 : 0.06));
  let prev = 0, soft = 0;
  for (let i = 0; i < len; i++) {
    const n = r() * 2 - 1;
    const hp = n - prev;
    prev = n;
    soft += 0.55 * (hp - soft); // tame the very top end
    b.add(at + i, soft * Math.exp(-i / (SR * (open ? 0.07 : 0.012))) * amp * 0.7, pan);
  }
}

function bassNote(b: Buf, at: number, dur: number, midi: number, amp: number, cutoff: number, wave: "saw" | "sine" | "square") {
  const len = Math.floor(dur * SR), f = mtof(midi);
  let ph = 0, lp1 = 0, lp2 = 0;
  const a = 1 - Math.exp((-2 * Math.PI * cutoff) / SR);
  for (let i = 0; i < len + SR * 0.05; i++) {
    ph = (ph + f / SR) % 1;
    let o = wave === "saw" ? ph * 2 - 1 : wave === "square" ? (ph < 0.5 ? 1 : -1) : Math.sin(2 * Math.PI * ph);
    if (wave === "sine") o = o * 0.9 + Math.sin(4 * Math.PI * ph) * 0.1;
    lp1 += a * (o - lp1);
    lp2 += a * (lp1 - lp2);
    const att = Math.min(1, i / (SR * 0.006));
    const rel = i > len ? Math.max(0, 1 - (i - len) / (SR * 0.05)) : 1;
    b.add(at + i, lp2 * att * rel * amp * (0.75 + 0.25 * Math.exp(-i / (SR * 0.2))));
  }
}

function padChord(b: Buf, at: number, dur: number, notes: number[], amp: number, cutoff: number, r: () => number) {
  const len = Math.floor(dur * SR), rel = Math.floor(SR * 0.6);
  const a = 1 - Math.exp((-2 * Math.PI * cutoff) / SR);
  notes.forEach((m, ni) => {
    const detunes = [-0.07, 0, 0.07];
    detunes.forEach((d, di) => {
      const f = mtof(m + d);
      let ph = r(), lp = 0, lp2 = 0;
      const pan = (di - 1) * 0.6 + (ni % 2 ? 0.1 : -0.1);
      for (let i = 0; i < len + rel; i++) {
        ph = (ph + f / SR) % 1;
        lp += a * (ph * 2 - 1 - lp);
        lp2 += a * (lp - lp2);
        const env = Math.min(1, i / (SR * 0.35)) * (i > len ? 1 - (i - len) / rel : 1);
        b.add(at + i, lp2 * env * amp, pan);
      }
    });
  });
}

/** Electric-piano-like keys (FM-ish sine with decaying overtone and tremolo). */
function keys(b: Buf, at: number, dur: number, midi: number, amp: number, pan = 0) {
  const len = Math.floor((dur + 0.4) * SR), f = mtof(midi);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const mod = Math.sin(2 * Math.PI * f * 2 * t) * 1.6 * Math.exp(-t * 6);
    const v = Math.sin(2 * Math.PI * f * t + mod) * Math.exp(-t * 2.2) * (1 + 0.15 * Math.sin(2 * Math.PI * 4.5 * t));
    const rel = t > dur ? Math.max(0, 1 - (t - dur) / 0.4) : 1;
    b.add(at + i, v * amp * rel * Math.min(1, i / 60), pan);
  }
}

function pluck(b: Buf, at: number, dur: number, midi: number, amp: number, wave: "saw" | "square" | "triangle", bright: number, pan = 0) {
  const len = Math.floor((dur + 0.15) * SR), f = mtof(midi);
  let ph = 0, lp = 0;
  for (let i = 0; i < len; i++) {
    ph = (ph + f / SR) % 1;
    const o = wave === "saw" ? ph * 2 - 1 : wave === "square" ? (ph < 0.5 ? 0.8 : -0.8) : 1 - 4 * Math.abs(ph - 0.5);
    const cutoff = 300 + bright * 5000 * Math.exp(-i / (SR * 0.12));
    lp += (1 - Math.exp((-2 * Math.PI * cutoff) / SR)) * (o - lp);
    const env = Math.min(1, i / 40) * Math.exp(-i / (SR * Math.max(0.12, dur * 0.8)));
    b.add(at + i, lp * env * amp, pan);
  }
}

// ── Effects ──────────────────────────────────────────────────────
function delayFx(src: Buf, dst: Buf, timeSec: number, feedback: number, mix: number) {
  const d = Math.floor(timeSec * SR);
  const L = new Float32Array(src.length), R = new Float32Array(src.length);
  let lpL = 0, lpR = 0;
  for (let i = 0; i < src.length; i++) {
    const inL = src.l[i]!, inR = src.r[i]!;
    const tapL = i >= d ? R[i - d]! : 0; // ping-pong
    const tapR = i >= d ? L[i - d]! : 0;
    lpL += 0.35 * (tapL - lpL);
    lpR += 0.35 * (tapR - lpR);
    L[i] = inR * 0.5 + inL * 0.2 + lpL * feedback;
    R[i] = inL * 0.5 + inR * 0.2 + lpR * feedback;
    dst.l[i]! += lpL * mix;
    dst.r[i]! += lpR * mix;
  }
}

function reverbFx(src: Buf, dst: Buf, size: number, mix: number) {
  const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((n) => Math.floor(n * size));
  const allp = [225, 556, 441].map((n) => Math.floor(n * size));
  for (const ch of ["l", "r"] as const) {
    const input = src[ch];
    const out = new Float32Array(src.length);
    const spread = ch === "r" ? 23 : 0;
    for (const c of combs) {
      const len = c + spread, buf = new Float32Array(len);
      let idx = 0, lp = 0;
      for (let i = 0; i < src.length; i++) {
        const y = buf[idx]!;
        lp = y * 0.75 + lp * 0.25;
        buf[idx] = input[i]! + lp * 0.8;
        out[i]! += y;
        idx = (idx + 1) % len;
      }
    }
    for (const a of allp) {
      const len = a + spread, buf = new Float32Array(len);
      let idx = 0;
      for (let i = 0; i < src.length; i++) {
        const bv = buf[idx]!, x = out[i]!;
        const y = -x + bv;
        buf[idx] = x + bv * 0.5;
        out[i] = y;
        idx = (idx + 1) % len;
      }
    }
    const d = dst[ch];
    for (let i = 0; i < src.length; i++) d[i]! += out[i]! * mix * 0.12;
  }
}

// ── Arrangement ──────────────────────────────────────────────────
interface StyleCfg {
  drums: "boombap" | "four" | "dnb" | "half" | "none" | "synthwave";
  swing: number;
  bassWave: "saw" | "sine" | "square";
  bassCut: number;
  bassPattern: "roots" | "eighths" | "offbeat" | "long";
  pad: number; // amp
  padCut: number;
  lead: "keys" | "pluck-saw" | "pluck-square" | "pluck-tri" | "none";
  leadDensity: number;
  reverb: number;
  delay: number;
  sidechain: number;
  lofi: boolean;
  sevenths: boolean;
}

const STYLES: Record<Style, StyleCfg> = {
  lofi: { drums: "boombap", swing: 0.16, bassWave: "sine", bassCut: 420, bassPattern: "roots", pad: 0.05, padCut: 900, lead: "keys", leadDensity: 0.45, reverb: 0.5, delay: 0.2, sidechain: 0.25, lofi: true, sevenths: true },
  chillhop: { drums: "boombap", swing: 0.12, bassWave: "sine", bassCut: 500, bassPattern: "roots", pad: 0.045, padCut: 1200, lead: "keys", leadDensity: 0.6, reverb: 0.45, delay: 0.25, sidechain: 0.2, lofi: false, sevenths: true },
  synthwave: { drums: "synthwave", swing: 0, bassWave: "saw", bassCut: 700, bassPattern: "eighths", pad: 0.05, padCut: 1800, lead: "pluck-square", leadDensity: 0.55, reverb: 0.7, delay: 0.35, sidechain: 0.45, lofi: false, sevenths: false },
  house: { drums: "four", swing: 0.04, bassWave: "saw", bassCut: 500, bassPattern: "offbeat", pad: 0.04, padCut: 2200, lead: "pluck-saw", leadDensity: 0.5, reverb: 0.4, delay: 0.3, sidechain: 0.6, lofi: false, sevenths: true },
  techno: { drums: "four", swing: 0, bassWave: "square", bassCut: 300, bassPattern: "offbeat", pad: 0.025, padCut: 900, lead: "pluck-saw", leadDensity: 0.35, reverb: 0.5, delay: 0.4, sidechain: 0.65, lofi: false, sevenths: false },
  ambient: { drums: "none", swing: 0, bassWave: "sine", bassCut: 250, bassPattern: "long", pad: 0.07, padCut: 1400, lead: "pluck-tri", leadDensity: 0.25, reverb: 1, delay: 0.45, sidechain: 0, lofi: false, sevenths: true },
  "drum-and-bass": { drums: "dnb", swing: 0, bassWave: "sine", bassCut: 300, bassPattern: "long", pad: 0.05, padCut: 1600, lead: "pluck-tri", leadDensity: 0.4, reverb: 0.6, delay: 0.3, sidechain: 0.3, lofi: false, sevenths: true },
  downtempo: { drums: "half", swing: 0.08, bassWave: "sine", bassCut: 380, bassPattern: "roots", pad: 0.055, padCut: 1100, lead: "keys", leadDensity: 0.35, reverb: 0.75, delay: 0.35, sidechain: 0.15, lofi: false, sevenths: true },
};

/** Section map → which layers play on each bar. */
function layersForBar(bar: number, bars: number) {
  const p = bar / bars;
  if (bar < 4) return { drums: bar >= 2, bass: false, pad: true, lead: false, fill: false };
  if (p > 0.92) return { drums: true, bass: true, pad: true, lead: false, fill: false };
  if (p > 0.55 && p <= 0.68) return { drums: false, bass: false, pad: true, lead: true, fill: false };
  return { drums: true, bass: true, pad: true, lead: bar >= Math.floor(bars * 0.3), fill: (bar + 1) % 8 === 0 };
}

export function renderSong(spec: SongSpec): { left: Float32Array; right: Float32Array; durationSec: number } {
  const r = rng(spec.seed);
  const cfg = STYLES[spec.style];
  const beat = 60 / spec.bpm;
  const barSec = beat * 4;
  const totalSec = spec.bars * barSec + 2.5;
  const n = Math.floor(totalSec * SR);
  const drums = new Buf(n), bass = new Buf(n), pad = new Buf(n), lead = new Buf(n), mix = new Buf(n);
  const scale = spec.minor ? MINOR : MAJOR;
  const progs = PROGRESSIONS[spec.minor ? "minor" : "major"];
  const prog = progs[Math.floor(r() * progs.length)]!;
  const deg = (d: number, octave = 0) => spec.root + scale[((d % 7) + 7) % 7]! + 12 * (Math.floor(d / 7) + octave);
  const chordOf = (d: number) => {
    const tones = [deg(d), deg(d + 2), deg(d + 4)];
    if (cfg.sevenths) tones.push(deg(d + 6));
    return tones;
  };
  const s = (sec: number) => Math.floor(sec * SR);
  const sw = (sixteenth: number) => (sixteenth % 2 === 1 ? cfg.swing * beat * 0.5 : 0);

  // Melody motif: 2 bars of 16ths with rests, from the pentatonic subset of the scale.
  const penta = spec.minor ? [0, 2, 3, 4, 6] : [0, 1, 2, 4, 5];
  const motif: (number | null)[] = Array.from({ length: 32 }, (_, i) => (r() < cfg.leadDensity * (i % 4 === 0 ? 1.4 : i % 2 === 0 ? 0.9 : 0.5) ? penta[Math.floor(r() * penta.length)]! + (r() < 0.2 ? 7 : 0) : null));
  const kickTimes: number[] = [];

  for (let bar = 0; bar < spec.bars; bar++) {
    const L = layersForBar(bar, spec.bars);
    const t0 = bar * barSec;
    const chordDeg = prog[bar % prog.length]!;

    if (L.pad && cfg.pad > 0) padChord(pad, s(t0), barSec, chordOf(chordDeg).map((m) => m), cfg.pad, cfg.padCut, r);

    if (L.bass) {
      const root = deg(chordDeg, -2);
      if (cfg.bassPattern === "roots") {
        bassNote(bass, s(t0), beat * 1.5, root, 0.32, cfg.bassCut, cfg.bassWave);
        bassNote(bass, s(t0 + beat * 2.5), beat * 1.2, r() < 0.5 ? root : root + 7, 0.28, cfg.bassCut, cfg.bassWave);
      } else if (cfg.bassPattern === "eighths") {
        for (let e = 0; e < 8; e++) bassNote(bass, s(t0 + e * beat * 0.5), beat * 0.42, root + (e % 4 === 3 ? 12 : 0), 0.22, cfg.bassCut, cfg.bassWave);
      } else if (cfg.bassPattern === "offbeat") {
        for (let q = 0; q < 4; q++) bassNote(bass, s(t0 + q * beat + beat * 0.5), beat * 0.35, root, 0.27, cfg.bassCut, cfg.bassWave);
      } else {
        bassNote(bass, s(t0), barSec * 0.95, root, 0.3, cfg.bassCut, cfg.bassWave);
      }
    }

    if (L.drums) {
      const k = (sec: number, amp = 0.9) => { kick(drums, s(sec), amp); kickTimes.push(sec); };
      switch (cfg.drums) {
        case "four":
          for (let q = 0; q < 4; q++) k(t0 + q * beat);
          for (let q = 0; q < 4; q++) hat(drums, s(t0 + q * beat + beat / 2), 0.22, r, spec.style === "house");
          for (let x = 0; x < 16; x++) if (spec.style === "techno" && x % 2 === 1) hat(drums, s(t0 + (x * beat) / 4), 0.07, r);
          if (spec.style === "house") { snare(drums, s(t0 + beat), 0.28, r); snare(drums, s(t0 + beat * 3), 0.28, r); }
          break;
        case "synthwave":
          k(t0); k(t0 + beat * 2);
          snare(drums, s(t0 + beat), 0.45, r, 0.12); snare(drums, s(t0 + beat * 3), 0.45, r, 0.12);
          for (let e = 0; e < 8; e++) hat(drums, s(t0 + e * beat * 0.5), 0.1, r);
          break;
        case "boombap":
          k(t0, 0.8); k(t0 + beat * 1.75 + sw(7), 0.6); k(t0 + beat * 2.5 + sw(10), 0.7);
          snare(drums, s(t0 + beat), 0.32, r); snare(drums, s(t0 + beat * 3), 0.32, r);
          for (let e = 0; e < 8; e++) hat(drums, s(t0 + e * beat * 0.5 + sw(e * 2 + 1) * (e % 2)), e % 2 ? 0.07 : 0.11, r);
          break;
        case "half":
          k(t0, 0.8); k(t0 + beat * 2.75, 0.5);
          snare(drums, s(t0 + beat * 2), 0.3, r, 0.11);
          for (let e = 0; e < 8; e++) hat(drums, s(t0 + e * beat * 0.5 + (e % 2 ? sw(1) : 0)), 0.07, r);
          break;
        case "dnb":
          k(t0, 0.85); k(t0 + beat * 2.5, 0.75);
          snare(drums, s(t0 + beat), 0.4, r); snare(drums, s(t0 + beat * 3), 0.4, r);
          if (r() < 0.5) snare(drums, s(t0 + beat * 3.75), 0.15, r);
          for (let x = 0; x < 8; x++) hat(drums, s(t0 + x * beat * 0.5), 0.1, r);
          break;
        case "none":
          break;
      }
      if (L.fill && cfg.drums !== "none") for (let x = 12; x < 16; x++) snare(drums, s(t0 + (x * beat) / 4), 0.12 + (x - 12) * 0.04, r);
    }

    if (L.lead && cfg.lead !== "none") {
      for (let x = 0; x < 16; x++) {
        const note = motif[(bar % 2) * 16 + x];
        if (note == null) continue;
        const variation = bar % 8 >= 4 && x % 8 === 6 ? 2 : 0;
        const midi = deg(note + variation, 1);
        const at = s(t0 + (x * beat) / 4 + sw(x));
        const dur = beat * (r() < 0.3 ? 0.5 : 0.25);
        const pan = (r() - 0.5) * 0.5;
        if (cfg.lead === "keys") keys(lead, at, dur * 1.5, midi, 0.13, pan);
        else pluck(lead, at, dur, midi, 0.1, cfg.lead === "pluck-saw" ? "saw" : cfg.lead === "pluck-square" ? "square" : "triangle", spec.style === "techno" ? 0.4 : 0.8, pan);
      }
    }
  }

  // Sidechain ducking of bass + pad from kick times.
  if (cfg.sidechain > 0 && kickTimes.length) {
    const duck = new Float32Array(n).fill(1);
    for (const kt of kickTimes) {
      const st = s(kt), len = s(0.25);
      for (let i = 0; i < len && st + i < n; i++) duck[st + i] = Math.min(duck[st + i]!, 1 - cfg.sidechain * Math.exp(-i / (SR * 0.08)));
    }
    for (let i = 0; i < n; i++) { pad.l[i]! *= duck[i]!; pad.r[i]! *= duck[i]!; bass.l[i]! *= 0.5 + 0.5 * duck[i]!; bass.r[i]! *= 0.5 + 0.5 * duck[i]!; }
  }

  // Sends.
  const send = new Buf(n);
  for (let i = 0; i < n; i++) {
    send.l[i] = pad.l[i]! * 0.6 + lead.l[i]! + drums.l[i]! * 0.08;
    send.r[i] = pad.r[i]! * 0.6 + lead.r[i]! + drums.r[i]! * 0.08;
  }
  if (cfg.delay > 0) {
    const leadOnly = new Buf(n);
    leadOnly.l.set(lead.l); leadOnly.r.set(lead.r);
    delayFx(leadOnly, mix, beat * 0.75, 0.42, cfg.delay);
  }
  reverbFx(send, mix, spec.style === "ambient" ? 1.6 : 1.1, cfg.reverb);

  // Sum and master.
  let crackleLp = 0;
  const fadeIn = s(barSec * 1.5), fadeOut = s(barSec * 2.5);
  let peak = 0;
  const out = new Buf(n);
  let toneL = 0, toneR = 0;
  for (let i = 0; i < n; i++) {
    let l = drums.l[i]! + bass.l[i]! + pad.l[i]! + lead.l[i]! + mix.l[i]!;
    let rr = drums.r[i]! + bass.r[i]! + pad.r[i]! + lead.r[i]! + mix.r[i]!;
    if (cfg.lofi) {
      const wob = 1 + 0.002 * Math.sin((2 * Math.PI * 0.4 * i) / SR);
      toneL += 0.35 * (l * wob - toneL); toneR += 0.35 * (rr * wob - toneR);
      l = toneL; rr = toneR;
      const c = r() < 0.0006 ? (r() - 0.5) * 0.25 : 0;
      crackleLp += 0.5 * ((r() - 0.5) * 0.006 + c - crackleLp);
      l += crackleLp; rr += crackleLp;
    }
    const g = Math.min(1, i / fadeIn) * Math.min(1, (n - i) / fadeOut);
    l = Math.tanh(l * 1.25 * g);
    rr = Math.tanh(rr * 1.25 * g);
    out.l[i] = l; out.r[i] = rr;
    peak = Math.max(peak, Math.abs(l), Math.abs(rr));
  }
  const norm = peak > 0 ? 0.89 / peak : 1;
  for (let i = 0; i < n; i++) { out.l[i]! *= norm; out.r[i]! *= norm; }
  return { left: out.l, right: out.r, durationSec: n / SR };
}

export function toPcm16(left: Float32Array, right: Float32Array): Buffer {
  const buf = Buffer.alloc(left.length * 4);
  for (let i = 0; i < left.length; i++) {
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(left[i]! * 32767))), i * 4);
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(right[i]! * 32767))), i * 4 + 2);
  }
  return buf;
}

export function wavFile(pcm: Buffer, channels = 2, sampleRate = SR): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * channels * 2, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
