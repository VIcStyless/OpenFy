"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Waveforms for local files, computed on this device from the file itself (decoded once, reduced
// to 160 peaks, kept in this browser's storage). No other source offers waveform data OpenFy may
// use: the YouTube and Audius APIs OpenFy uses offer none, and SoundCloud's widget draws its own.
import { useEffect, useState } from "react";
import { getFile } from "./local-db";
import type { PlayerTrack } from "./player";

const N = 160;
const MAX_BYTES = 80 * 1024 * 1024;
const MAX_MS = 25 * 60_000;
const mem = new Map<string, number[]>();
const pending = new Map<string, Promise<number[] | null>>();
const storeKey = (id: string) => `ofy-peaks:${id}`;

function decode(raw: string): number[] {
  return Array.from(atob(raw), (c) => c.charCodeAt(0));
}
function encode(peaks: number[]): string {
  return btoa(String.fromCharCode(...peaks));
}

async function compute(id: string): Promise<number[] | null> {
  const blob = await getFile(id);
  if (!blob || blob.size > MAX_BYTES) return null;
  const ctx = new OfflineAudioContext(1, 1, 44_100);
  const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  const channels = Array.from({ length: Math.min(2, audio.numberOfChannels) }, (_, c) => audio.getChannelData(c));
  const block = Math.max(1, Math.floor(audio.length / N));
  const step = Math.max(1, Math.floor(block / 400)); // sampling within each block is plenty for a picture
  const raw: number[] = [];
  for (let i = 0; i < N; i++) {
    let peak = 0;
    const end = Math.min(audio.length, (i + 1) * block);
    for (let j = i * block; j < end; j += step) for (const ch of channels) { const v = Math.abs(ch[j]!); if (v > peak) peak = v; }
    raw.push(peak);
  }
  const max = Math.max(...raw, 1e-6);
  const peaks = raw.map((v) => Math.round((v / max) * 255));
  try { localStorage.setItem(storeKey(id), encode(peaks)); } catch { /* storage full or unavailable: keep it in memory */ }
  return peaks;
}

async function loadPeaks(id: string, durationMs: number): Promise<number[] | null> {
  const known = mem.get(id);
  if (known) return known;
  try {
    const raw = localStorage.getItem(storeKey(id));
    if (raw) { const p = decode(raw); mem.set(id, p); return p; }
  } catch { /* storage unavailable */ }
  if (durationMs > MAX_MS) return null;
  let p = pending.get(id);
  if (!p) {
    p = compute(id).catch(() => null).then((peaks) => { if (peaks) mem.set(id, peaks); pending.delete(id); return peaks; });
    pending.set(id, p);
  }
  return p;
}

/** 160 peaks (0–255) for a local track, or null for other sources / while computing. */
export function usePeaks(track: Pick<PlayerTrack, "id" | "source" | "durationMs"> | null): number[] | null {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const id = track?.source === "local" ? track.id : null;
  const durationMs = track?.durationMs ?? 0;
  useEffect(() => {
    setPeaks(id ? mem.get(id) ?? null : null);
    if (!id) return;
    let alive = true;
    void loadPeaks(id, durationMs).then((p) => { if (alive) setPeaks(p); });
    return () => { alive = false; };
  }, [id, durationMs]);
  return peaks;
}
