// SPDX-License-Identifier: AGPL-3.0-only
// Local music library stored in the browser (IndexedDB). Files never leave the device.
"use client";

export interface LocalTrack {
  id: string; // content fingerprint
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  year: number | null;
  genre: string | null;
  trackNo: number | null;
  durationMs: number;
  mime: string;
  size: number;
  fileName: string;
  bpm: number | null;
  hasCover: boolean;
  bitrate: number | null;
  sampleRate: number | null;
  lossless: boolean;
  addedAt: number;
  missing: string[]; // which tags were missing and inferred
}

export interface LocalPlaylist { id: string; title: string; trackIds: string[]; createdAt: number; updatedAt: number }
export interface LocalHistoryEntry { id?: number; trackId: string; title: string; artist: string; playedAt: number; msPlayed: number }

const DB_NAME = "openfy-local";
const VERSION = 1;
let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("tracks")) db.createObjectStore("tracks", { keyPath: "id" });
      if (!db.objectStoreNames.contains("files")) db.createObjectStore("files");
      if (!db.objectStoreNames.contains("covers")) db.createObjectStore("covers");
      if (!db.objectStoreNames.contains("playlists")) db.createObjectStore("playlists", { keyPath: "id" });
      if (!db.objectStoreNames.contains("history")) db.createObjectStore("history", { keyPath: "id", autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(stores, mode);
        let result: T;
        const r = fn(t);
        if (r) r.onsuccess = () => (result = r.result);
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error ?? new Error("Transaction aborted"));
      }),
  );
}

export const listTracks = () => tx<LocalTrack[]>(["tracks"], "readonly", (t) => t.objectStore("tracks").getAll());
export const getFile = (id: string) => tx<Blob | undefined>(["files"], "readonly", (t) => t.objectStore("files").get(id));
export const getCover = (id: string) => tx<Blob | undefined>(["covers"], "readonly", (t) => t.objectStore("covers").get(id));
export const listPlaylists = () => tx<LocalPlaylist[]>(["playlists"], "readonly", (t) => t.objectStore("playlists").getAll());
export const savePlaylist = (p: LocalPlaylist) => tx(["playlists"], "readwrite", (t) => t.objectStore("playlists").put(p));
export const deletePlaylist = (id: string) => tx(["playlists"], "readwrite", (t) => t.objectStore("playlists").delete(id));

export async function deleteTracks(ids: string[]) {
  await tx(["tracks", "files", "covers"], "readwrite", (t) => {
    for (const id of ids) {
      t.objectStore("tracks").delete(id);
      t.objectStore("files").delete(id);
      t.objectStore("covers").delete(id);
    }
  });
  const pls = await listPlaylists();
  for (const p of pls) if (p.trackIds.some((x) => ids.includes(x))) await savePlaylist({ ...p, trackIds: p.trackIds.filter((x) => !ids.includes(x)), updatedAt: Date.now() });
}

export async function clearLibrary() {
  await tx(["tracks", "files", "covers", "playlists", "history"], "readwrite", (t) => {
    for (const s of ["tracks", "files", "covers", "playlists", "history"]) t.objectStore(s).clear();
  });
}

export async function addHistory(e: LocalHistoryEntry) {
  await tx(["history"], "readwrite", (t) => t.objectStore("history").add(e));
}
export async function listHistory(limit = 50): Promise<LocalHistoryEntry[]> {
  const all = await tx<LocalHistoryEntry[]>(["history"], "readonly", (t) => t.objectStore("history").getAll());
  return all.sort((a, b) => b.playedAt - a.playedAt).slice(0, limit);
}

// ── Import ───────────────────────────────────────────────────────
const AUDIO_EXT: Record<string, string> = { mp3: "audio/mpeg", wav: "audio/wav", flac: "audio/flac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", m4a: "audio/mp4", aac: "audio/aac", webm: "audio/webm" };

export function audioMime(file: File): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (AUDIO_EXT[ext]) return AUDIO_EXT[ext]!;
  if (file.type.startsWith("audio/")) return file.type;
  return null;
}

export function browserCanPlay(mime: string): boolean {
  if (typeof Audio === "undefined") return false;
  return new Audio().canPlayType(mime) !== "";
}

/** Fast content fingerprint: SHA-256 over size + first 2 MB + last 1 MB. */
async function fingerprint(file: File): Promise<string> {
  const head = await file.slice(0, 2 * 1024 * 1024).arrayBuffer();
  const tail = file.size > 3 * 1024 * 1024 ? await file.slice(file.size - 1024 * 1024).arrayBuffer() : new ArrayBuffer(0);
  const sizeBytes = new TextEncoder().encode(String(file.size));
  const buf = new Uint8Array(sizeBytes.byteLength + head.byteLength + tail.byteLength);
  buf.set(sizeBytes, 0);
  buf.set(new Uint8Array(head), sizeBytes.byteLength);
  buf.set(new Uint8Array(tail), sizeBytes.byteLength + head.byteLength);
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

function durationViaElement(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    a.preload = "metadata";
    const done = (v: number) => { URL.revokeObjectURL(url); resolve(v); };
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? a.duration : 0);
    a.onerror = () => done(0);
    setTimeout(() => done(0), 8000);
    a.src = url;
  });
}

function fromFileName(name: string) {
  const base = name.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim();
  const m = /^(?:\d{1,3}[\s.-]+)?(.+?)\s+-\s+(.+)$/.exec(base);
  return m ? { artist: m[1]!.trim(), title: m[2]!.trim() } : { artist: null, title: base.replace(/^\d{1,3}[\s.-]+/, "") };
}

export interface ImportResult { added: LocalTrack[]; duplicates: string[]; unsupported: string[]; failed: string[] }

export async function importFiles(files: File[], onProgress?: (done: number, total: number) => void): Promise<ImportResult> {
  const result: ImportResult = { added: [], duplicates: [], unsupported: [], failed: [] };
  const existing = new Set((await listTracks()).map((t) => t.id));
  const { parseBlob } = await import("music-metadata");
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => undefined);
  let i = 0;
  for (const file of files) {
    onProgress?.(i++, files.length);
    const mime = audioMime(file);
    if (!mime) { result.unsupported.push(file.name); continue; }
    try {
      const id = await fingerprint(file);
      if (existing.has(id)) { result.duplicates.push(file.name); continue; }
      let common: Awaited<ReturnType<typeof parseBlob>>["common"] | null = null;
      let format: Awaited<ReturnType<typeof parseBlob>>["format"] | null = null;
      try {
        const meta = await parseBlob(file, { duration: true });
        common = meta.common;
        format = meta.format;
      } catch { /* untagged or unparseable: fall back to filename */ }
      const guess = fromFileName(file.name);
      const missing: string[] = [];
      const title = common?.title?.trim() || (missing.push("title"), guess.title);
      const artist = common?.artist?.trim() || common?.albumArtist?.trim() || (missing.push("artist"), guess.artist ?? "Unknown artist");
      const album = common?.album?.trim() || (missing.push("album"), "Unknown album");
      let durationSec = format?.duration ?? 0;
      if (!durationSec) durationSec = await durationViaElement(file);
      const pic = common?.picture?.[0];
      const track: LocalTrack = {
        id, title, artist, album, albumArtist: common?.albumArtist?.trim() || artist, year: common?.year ?? null,
        genre: common?.genres?.[0] ?? null, trackNo: common?.trackNumber ?? null, durationMs: Math.round(durationSec * 1000),
        mime, size: file.size, fileName: file.name, bpm: common?.bpm ? Math.round(common.bpm) : null, hasCover: !!pic,
        bitrate: format?.bitrate ? Math.round(format.bitrate / 1000) : null, sampleRate: format?.sampleRate ?? null,
        lossless: !!format?.lossless, addedAt: Date.now(), missing,
      };
      await tx(["tracks", "files", "covers"], "readwrite", (t) => {
        t.objectStore("tracks").put(track);
        t.objectStore("files").put(file, id);
        if (pic) t.objectStore("covers").put(new Blob([new Uint8Array(pic.data)], { type: pic.format || "image/jpeg" }), id);
      });
      existing.add(id);
      result.added.push(track);
    } catch (e) {
      console.warn("Import failed", file.name, e);
      result.failed.push(file.name);
    }
  }
  onProgress?.(files.length, files.length);
  return result;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
/** Groups tracks that look like the same song (same artist+title, durations within 2 s). */
export function findLikelyDuplicates(tracks: LocalTrack[]): LocalTrack[][] {
  const groups = new Map<string, LocalTrack[]>();
  for (const t of tracks) {
    const k = `${norm(t.artist)}|${norm(t.title)}`;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const out: LocalTrack[][] = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const sorted = [...g].sort((a, b) => a.durationMs - b.durationMs);
    const cluster = sorted.filter((t) => Math.abs(t.durationMs - sorted[0]!.durationMs) <= 2000);
    if (cluster.length > 1) out.push(cluster);
  }
  return out;
}
