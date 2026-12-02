"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Lyrics transcription on the listener's device (see workers/transcribe.worker.ts), for songs whose
// audio the browser can read: local files and songs uploaded to OpenFy. YouTube doesn't give apps
// its audio, and Audius streams come from servers OpenFy's security policy doesn't let scripts
// read, so those can't be transcribed. Results are kept in this browser (localStorage).
import { transcriptToLines, type LyricLine } from "@openfy/shared";
import { create } from "zustand";
import type { PlayerTrack } from "./player";

export const TRANSCRIBE_LANGUAGES = [
  { id: "", label: "Detect the language" }, { id: "spanish", label: "Spanish" }, { id: "english", label: "English" }, { id: "portuguese", label: "Portuguese" },
  { id: "french", label: "French" }, { id: "italian", label: "Italian" }, { id: "german", label: "German" },
] as const;

const MAX_SECONDS = 12 * 60;
const KEY = (id: string) => `ofy-transcript:${id}`;
const INDEX = "ofy-transcripts";

export const canTranscribe = (t: PlayerTrack | null): boolean =>
  !!t && (t.source === "local" || t.source === "catalog") && typeof window !== "undefined" && "AudioContext" in window && "Worker" in window;

export interface SavedTranscript { lines: LyricLine[]; at: number; language: string }

export function loadTranscript(trackId: string): SavedTranscript | null {
  try {
    const raw = localStorage.getItem(KEY(trackId));
    const v = raw ? (JSON.parse(raw) as SavedTranscript) : null;
    return v && Array.isArray(v.lines) && v.lines.length ? v : null;
  } catch {
    return null;
  }
}

function readIndex(): string[] {
  try { return (JSON.parse(localStorage.getItem(INDEX) ?? "[]") as string[]).filter((k) => typeof k === "string"); } catch { return []; }
}

function saveTranscript(trackId: string, data: SavedTranscript) {
  try {
    const index = readIndex().filter((k) => k !== trackId);
    index.push(trackId);
    while (index.length > 60) localStorage.removeItem(KEY(index.shift()!));
    localStorage.setItem(KEY(trackId), JSON.stringify(data));
    localStorage.setItem(INDEX, JSON.stringify(index));
  } catch { /* storage full or blocked: nothing saved */ }
}

export function deleteTranscript(trackId: string) {
  try {
    localStorage.removeItem(KEY(trackId));
    localStorage.setItem(INDEX, JSON.stringify(readIndex().filter((k) => k !== trackId)));
  } catch { /* storage unavailable */ }
}

async function audioOf(t: PlayerTrack): Promise<Blob> {
  if (t.source === "local") {
    const { getFile } = await import("./local-db");
    const blob = await getFile(t.id);
    if (!blob) throw new Error("This file isn't available any more. Add it again in Local Files.");
    return blob;
  }
  const res = await fetch(t.streamUrl ?? `/api/v1/tracks/${t.id}/stream`);
  if (!res.ok) throw new Error("Couldn't load this song's audio.");
  return res.blob();
}

/** Decodes the song and resamples it to 16 kHz mono, the input Whisper expects. */
async function to16kMono(blob: Blob): Promise<Float32Array> {
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    if (decoded.duration > MAX_SECONDS) throw new Error("Songs longer than 12 minutes can't be transcribed.");
    const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16_000), 16_000);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination); // a mono destination mixes the channels down
    src.start();
    return new Float32Array((await offline.startRendering()).getChannelData(0));
  } finally {
    void ctx.close();
  }
}

type WorkerMessage =
  | { type: "progress"; loaded: number; total: number }
  | { type: "status"; status: "loading" | "transcribing" }
  | { type: "result"; text: string; chunks: { timestamp: [number, number | null]; text: string }[] }
  | { type: "error"; message: string };

export type TranscribeStatus = "idle" | "preparing" | "loading" | "transcribing" | "done" | "error";

interface TranscriptionState {
  trackId: string | null;
  status: TranscribeStatus;
  loaded: number;
  total: number;
  startedAt: number;
  error: string | null;
  start: (track: PlayerTrack, language: string) => Promise<void>;
  cancel: () => void;
}

let worker: Worker | null = null;

export const useTranscription = create<TranscriptionState>()((set, get) => ({
  trackId: null,
  status: "idle",
  loaded: 0,
  total: 0,
  startedAt: 0,
  error: null,
  cancel: () => {
    worker?.terminate();
    worker = null;
    set({ trackId: null, status: "idle", error: null });
  },
  start: async (track, language) => {
    const busy = get().status;
    if (busy === "preparing" || busy === "loading" || busy === "transcribing") return;
    set({ trackId: track.id, status: "preparing", loaded: 0, total: 0, startedAt: Date.now(), error: null });
    try {
      const audio = await to16kMono(await audioOf(track));
      if (get().trackId !== track.id) return; // cancelled
      worker ??= new Worker(new URL("../workers/transcribe.worker.ts", import.meta.url), { type: "module" });
      const w = worker;
      const result = await new Promise<Extract<WorkerMessage, { type: "result" }>>((resolve, reject) => {
        w.onmessage = (e: MessageEvent<WorkerMessage>) => {
          const m = e.data;
          if (m.type === "progress") set({ loaded: m.loaded, total: m.total });
          else if (m.type === "status") set({ status: m.status });
          else if (m.type === "result") resolve(m);
          else reject(new Error(m.message));
        };
        w.onerror = (e) => reject(new Error(e.message || "The speech model couldn't run in this browser."));
        w.postMessage({ audio, language: language || null }, [audio.buffer]);
      });
      const lines = transcriptToLines(result.chunks);
      if (!lines.length) throw new Error("No singing was recognised in this song.");
      saveTranscript(track.id, { lines, at: Date.now(), language });
      set({ status: "done" });
    } catch (e) {
      if (get().trackId !== track.id) return;
      const msg = e instanceof Error ? e.message : String(e);
      console.warn("[openfy] lyrics transcription failed:", msg);
      set({ status: "error", error: /fetch|network|load/i.test(msg) && !/audio|file/i.test(msg) ? "The speech model couldn't be downloaded. Check your connection and try again." : msg });
    }
  },
}));
