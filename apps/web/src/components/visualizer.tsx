"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy Visualizer — real-time, audio-reactive canvas driven by the engine's AnalyserNode.

import { useEffect, useRef } from "react";
import { getEngine, usePlayer } from "@/lib/player";
import { Cover, cn } from "./ui";

export type VizMode = "bars" | "radial" | "wave" | "spectrum" | "particles";
export const VIZ_MODES: { id: VizMode; label: string }[] = [
  { id: "radial", label: "Radial" }, { id: "bars", label: "Bars" }, { id: "spectrum", label: "Spectrum" }, { id: "wave", label: "Wave" }, { id: "particles", label: "Particles" },
];

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("reduce-motion");

export function Visualizer({ mode = "bars", className, intensity = 1 }: { mode?: VizMode; className?: string; intensity?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const playing = usePlayer((s) => s.status === "playing");

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const reduce = reducedMotion();
    let raf = 0;
    const engine = getEngine();
    const bins = engine?.analyserBins ?? 1024;
    const freq = new Uint8Array(new ArrayBuffer(bins));
    const wave = new Uint8Array(new ArrayBuffer(bins * 2));
    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue("--ofy-accent").trim() || "#a78bfa";
    const accent2 = css.getPropertyValue("--ofy-accent-2").trim() || "#22d3ee";
    let t = 0;
    // Spectrum: smoothed levels and falling peak markers. Particles: orbiting points.
    const SPEC = 120;
    const level = new Float32Array(SPEC), peak = new Float32Array(SPEC);
    const particles = Array.from({ length: 150 }, (_, i) => ({ a: (i / 150) * Math.PI * 2 + Math.random(), r: 0.35 + Math.random() * 0.65, s: 0.4 + Math.random(), size: Math.random() }));
    const band = (from: number, to: number) => { let e = 0; for (let i = from; i < to; i++) e += freq[i] ?? 0; return e / ((to - from) * 255); };

    const resize = () => {
      const r = c.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.max(1, r.width * dpr);
      c.height = Math.max(1, r.height * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(c);

    const draw = () => {
      t += 0.016;
      const W = c.width, H = c.height;
      if (mode === "particles") {
        // Fade the previous frame instead of clearing: motion trails.
        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = "rgba(0,0,0,0.2)";
        ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = "source-over";
      } else ctx.clearRect(0, 0, W, H);
      const live = engine?.getFrequencyData(freq) ?? false;
      if (!live) {
        // No analyser yet (playback not started or Web Audio unavailable): gentle idle motion.
        for (let i = 0; i < freq.length; i++) freq[i] = playing ? 0 : Math.max(0, 40 + 30 * Math.sin(i * 0.05 + t * 2));
      }
      const grad = ctx.createLinearGradient(0, H, W, 0);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, accent2);

      if (mode === "spectrum") {
        const fill = ctx.createLinearGradient(0, 0, 0, H);
        fill.addColorStop(0, accent);
        fill.addColorStop(1, "transparent");
        const pts: [number, number][] = [];
        for (let i = 0; i < SPEC; i++) {
          const idx = Math.floor(Math.pow(i / SPEC, 2) * bins * 0.75) + 1;
          const v = (freq[idx]! + (freq[idx + 1] ?? 0)) / 510;
          level[i] = level[i]! * 0.6 + v * 0.4;
          peak[i] = Math.max(level[i]!, peak[i]! - 0.006);
          pts.push([(i / (SPEC - 1)) * W, H - level[i]! * H * 0.85 * intensity]);
        }
        ctx.beginPath();
        ctx.moveTo(0, H);
        ctx.lineTo(pts[0]![0], pts[0]![1]);
        for (let i = 1; i < pts.length; i++) {
          const [x0, y0] = pts[i - 1]!, [x1, y1] = pts[i]!;
          ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
        }
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.lineWidth = Math.max(2, H / 160);
        ctx.strokeStyle = grad;
        ctx.shadowColor = accent;
        ctx.shadowBlur = 14;
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = accent2;
        for (let i = 0; i < SPEC; i += 3) {
          ctx.beginPath();
          ctx.arc((i / (SPEC - 1)) * W, H - peak[i]! * H * 0.85 * intensity - 6, Math.max(1.5, W / 500), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (mode === "particles") {
        const cx = W / 2, cy = H / 2, m = Math.min(W, H);
        const bass = band(0, 16), mids = band(16, 140), highs = band(140, 420);
        ctx.fillStyle = grad;
        ctx.globalAlpha = 0.12 + bass * 0.35;
        ctx.beginPath();
        ctx.arc(cx, cy, m * (0.14 + bass * 0.1), 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i]!;
          p.a += p.s * (0.002 + mids * 0.02);
          const radius = m * (0.2 + p.r * 0.28 * (1 + bass * 0.7 * intensity));
          ctx.globalAlpha = 0.35 + p.size * 0.5;
          ctx.fillStyle = i % 2 ? accent : accent2;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(p.a) * radius, cy + Math.sin(p.a) * radius * 0.92, Math.max(1, m / 400) * (1 + p.size * 1.5 + highs * 4), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (mode === "wave") {
        engine?.getWaveformData(wave);
        ctx.lineWidth = Math.max(2, H / 120);
        ctx.strokeStyle = grad;
        ctx.shadowColor = accent;
        ctx.shadowBlur = 18;
        ctx.beginPath();
        const n = live ? wave.length : 256;
        for (let i = 0; i < n; i++) {
          const v = live ? (wave[i]! - 128) / 128 : Math.sin(i * 0.08 + t * 3) * 0.15;
          const x = (i / (n - 1)) * W, y = H / 2 + v * H * 0.42 * intensity;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
      } else if (mode === "radial") {
        const cx = W / 2, cy = H / 2, base = Math.min(W, H) * 0.22;
        const n = 96;
        let energy = 0;
        for (let i = 0; i < 32; i++) energy += freq[i]!;
        energy /= 32 * 255;
        ctx.fillStyle = grad;
        ctx.globalAlpha = 0.18 + energy * 0.4;
        ctx.beginPath();
        ctx.arc(cx, cy, base * (0.85 + energy * 0.35), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = grad;
        ctx.lineCap = "round";
        ctx.lineWidth = Math.max(2, (Math.PI * 2 * base) / n / 2.2);
        for (let i = 0; i < n; i++) {
          const v = freq[Math.floor((i / n) * bins * 0.55)]! / 255;
          const a = (i / n) * Math.PI * 2 + t * 0.15;
          const r1 = base, r2 = base + v * Math.min(W, H) * 0.26 * intensity + 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
          ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
          ctx.stroke();
        }
      } else {
        const n = Math.min(96, Math.floor(W / 10));
        const gap = W / n * 0.28, bw = W / n - gap;
        ctx.fillStyle = grad;
        for (let i = 0; i < n; i++) {
          // Log-ish frequency mapping so bass doesn't dominate the left side.
          const idx = Math.floor(Math.pow(i / n, 1.7) * bins * 0.7);
          const v = freq[idx]! / 255;
          const h = Math.max(2, v * H * 0.9 * intensity);
          const x = i * (bw + gap) + gap / 2;
          ctx.globalAlpha = 0.55 + v * 0.45;
          ctx.beginPath();
          ctx.roundRect(x, H - h, bw, h, Math.min(bw / 2, 6));
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      if (!reduce) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [mode, playing, intensity]);

  // Decorative: never block clicks on what it overlaps (it extends past its box in radial mode).
  return <canvas ref={canvas} className={cn("pointer-events-none", className)} aria-hidden />;
}

/**
 * Blurred cover art behind Now Playing that breathes with the music: scale and brightness follow
 * the bass from the engine's analyser (OpenFy catalog, Audius and local files).
 */
export function ArtBackdrop({ src, reactive }: { src: string; reactive: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const playing = usePlayer((s) => s.status === "playing");
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.setProperty("--energy", "0");
    if (!reactive || !playing || reducedMotion()) return;
    const engine = getEngine();
    const freq = new Uint8Array(new ArrayBuffer(engine?.analyserBins ?? 1024));
    let raf = 0, smooth = 0;
    const tick = () => {
      if (engine?.getFrequencyData(freq)) {
        let e = 0;
        for (let i = 0; i < 24; i++) e += freq[i]!;
        smooth = smooth * 0.86 + (e / (24 * 255)) * 0.14;
        el.style.setProperty("--energy", smooth.toFixed(3));
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [reactive, playing]);
  return (
    <div ref={box} aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" style={{ opacity: "calc(0.32 + var(--energy, 0) * 0.45)" }}>
      <div className="size-full" style={{ transform: "scale(calc(1 + var(--energy, 0) * 0.18))" }}>
        <Cover src={src} alt="" className="animate-drift size-full scale-150 blur-3xl" rounded="" />
      </div>
    </div>
  );
}
