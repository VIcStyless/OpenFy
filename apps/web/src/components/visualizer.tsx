"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy Visualizer — real-time, audio-reactive canvas driven by the engine's AnalyserNode.

import { useEffect, useRef } from "react";
import { getEngine, usePlayer } from "@/lib/player";

export type VizMode = "bars" | "radial" | "wave";

export function Visualizer({ mode = "bars", className, intensity = 1 }: { mode?: VizMode; className?: string; intensity?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const playing = usePlayer((s) => s.status === "playing");

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("reduce-motion");
    let raf = 0;
    const engine = getEngine();
    const bins = engine?.analyserBins ?? 1024;
    const freq = new Uint8Array(new ArrayBuffer(bins));
    const wave = new Uint8Array(new ArrayBuffer(bins * 2));
    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue("--ofy-accent").trim() || "#a78bfa";
    const accent2 = css.getPropertyValue("--ofy-accent-2").trim() || "#22d3ee";
    let t = 0;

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
      ctx.clearRect(0, 0, W, H);
      const live = engine?.getFrequencyData(freq) ?? false;
      if (!live) {
        // No analyser yet (playback not started or Web Audio unavailable): gentle idle motion.
        for (let i = 0; i < freq.length; i++) freq[i] = playing ? 0 : Math.max(0, 40 + 30 * Math.sin(i * 0.05 + t * 2));
      }
      const grad = ctx.createLinearGradient(0, H, W, 0);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, accent2);

      if (mode === "wave") {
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

  return <canvas ref={canvas} className={className} aria-hidden />;
}
