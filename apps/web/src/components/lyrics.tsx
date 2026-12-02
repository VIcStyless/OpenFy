"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Lyrics for the song that is playing — any source. Timed (LRC) lyrics follow the music: the
// current line is highlighted and kept in view, and tapping a line seeks there. Sources: lyrics
// entered by the artist, lyrics embedded in a local file's tags (read on this device), or the
// open LRCLIB database through the OpenFy server (local files only when the listener opts in).

import { loadImportedLyrics } from "@/lib/local-lyrics";
import { activeLineIndex, lyricsFromText, type LyricLine, type LyricsDTO } from "@openfy/shared";
import { Crosshair, Minus, Music2, Plus, RotateCcw, Trash2, Wand2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { api, ApiError } from "@/lib/api";
import { isExternal, usePlayer, type PlayerTrack } from "@/lib/player";
import { canTranscribe, deleteTranscript, loadTranscript, TRANSCRIBE_LANGUAGES, useTranscription } from "@/lib/transcribe";
import { Button, Skeleton, Switch, cn } from "./ui";

const LOCAL_LOOKUP_KEY = "ofy-lyrics-local-lookup";
const offsetKey = (id: string) => `ofy-lyrics-offset:${id}`;

function readLocal(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeLocal(key: string, value: string | null) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* storage unavailable */ }
}

/** Lyrics embedded in a local file's tags (ID3 USLT/SYLT, Vorbis LYRICS…), parsed on this device. */
async function embeddedLyrics(t: PlayerTrack): Promise<LyricsDTO | null> {
  const { getFile } = await import("@/lib/local-db");
  const blob = await getFile(t.id);
  if (!blob) return null;
  const { parseBlob } = await import("music-metadata");
  const { common } = await parseBlob(blob, { skipCovers: true, duration: false });
  const raw = (common as { lyrics?: unknown[] }).lyrics ?? [];
  for (const entry of raw) {
    if (typeof entry === "string") {
      const dto = lyricsFromText(entry, "file", t.durationMs / 1000);
      if (dto) return dto;
      continue;
    }
    const tag = entry as { text?: string; syncText?: { text: string; timestamp?: number }[] };
    const timed = tag.syncText?.filter((l) => typeof l.timestamp === "number") ?? [];
    if (timed.length > 1) {
      const synced: LyricLine[] = timed.map((l) => ({ timeMs: l.timestamp!, text: l.text.trim() })).sort((a, b) => a.timeMs - b.timeMs);
      return { source: "file", synced, plain: synced.map((l) => l.text).join("\n"), instrumental: false, durationSec: t.durationMs / 1000 };
    }
    const text = tag.text ?? tag.syncText?.map((l) => l.text).join("\n");
    const dto = text ? lyricsFromText(text, "file", t.durationMs / 1000) : null;
    if (dto) return dto;
  }
  return null;
}

type Result = { lyrics: LyricsDTO | null; lookup: boolean };

function lookupPath(t: PlayerTrack) {
  if (t.source === "catalog") return `lyrics?trackId=${encodeURIComponent(t.id)}`;
  const p = new URLSearchParams({ title: t.title, artist: t.artist });
  if (t.album) p.set("album", t.album);
  if (t.durationMs > 0) p.set("duration", String(Math.round(t.durationMs / 1000)));
  return `lyrics?${p}`;
}

/** Lyrics for a player track, with the opt-in for looking up local files online. */
export function useLyrics(track: PlayerTrack | null) {
  const [localLookup, setLocalLookupState] = useState(false);
  useEffect(() => setLocalLookupState(readLocal(LOCAL_LOOKUP_KEY) === "1"), []);
  const setLocalLookup = (on: boolean) => { writeLocal(LOCAL_LOOKUP_KEY, on ? "1" : null); setLocalLookupState(on); };
  const key = track ? ["lyrics", track.source, track.id, track.source === "local" && localLookup ? "online" : ""] : null;
  const swr = useSWR<Result>(key, async () => {
    const t = track!;
    let res: Result;
    if (t.source === "local") {
      // Lyrics the listener imported for this file come first.
      const imported = loadImportedLyrics(t.id);
      const fromImport = imported ? lyricsFromText(imported, "file", t.durationMs / 1000) : null;
      if (fromImport) return { lyrics: fromImport, lookup: localLookup };
      const own = await embeddedLyrics(t).catch(() => null);
      res = own || !localLookup ? { lyrics: own, lookup: localLookup } : await api<Result>(lookupPath(t));
    } else res = await api<Result>(lookupPath(t));
    // No lyrics anywhere: a transcription made earlier on this device, if any.
    const saved = !res.lyrics && canTranscribe(t) ? loadTranscript(t.id) : null;
    return saved ? { ...res, lyrics: { source: "transcription", synced: saved.lines, plain: saved.lines.map((l) => l.text).join("\n"), instrumental: false, durationSec: t.durationMs / 1000 } } : res;
  }, { revalidateOnFocus: false, shouldRetryOnError: false, keepPreviousData: false });
  return { ...swr, localLookup, setLocalLookup };
}

/** Playback position in ms, interpolated between player updates; calls `onFrame` every animation frame. */
function usePlaybackFrames(onFrame: (ms: number) => void, external: boolean) {
  const cb = useRef(onFrame);
  cb.current = onFrame;
  useEffect(() => {
    let raf = 0;
    let lastPos = usePlayer.getState().position;
    let lastAt = performance.now();
    const unsub = usePlayer.subscribe((s, prev) => {
      if (s.position !== prev.position || s.status !== prev.status) { lastPos = s.position; lastAt = performance.now(); }
    });
    const tick = () => {
      const s = usePlayer.getState();
      const elapsed = s.status === "playing" ? Math.min(1.5, (performance.now() - lastAt) / 1000) * (external ? 1 : s.rate) : 0;
      cb.current((lastPos + elapsed) * 1000);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => { cancelAnimationFrame(raf); unsub(); };
  }, [external]);
}

const ATTRIBUTION: Record<LyricsDTO["source"], React.ReactNode> = {
  openfy: "Lyrics provided by the artist",
  file: "Lyrics from the file's tags",
  lrclib: <>Lyrics from <a href="https://lrclib.net" target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-fg hover:underline">LRCLIB</a>, an open lyrics database</>,
  transcription: "Transcribed automatically on this device: it may contain mistakes",
};

export function LyricsView({ track, variant = "panel", className }: { track: PlayerTrack | null; variant?: "panel" | "stage"; className?: string }) {
  const { data, error, isLoading, mutate, localLookup, setLocalLookup } = useLyrics(track);
  if (!track) return <p className="p-2 text-sm text-muted">Nothing playing.</p>;
  if (isLoading) return <LyricsSkeleton variant={variant} />;
  if (error) {
    return (
      <div className={cn("space-y-3 p-2 text-sm text-muted", className)}>
        <p className="text-base font-semibold text-fg">Couldn&apos;t load lyrics</p>
        <p>{error instanceof ApiError ? error.message : "Something went wrong."}</p>
        <Button size="sm" variant="secondary" icon={<RotateCcw className="size-4" />} onClick={() => void mutate()}>Try again</Button>
      </div>
    );
  }
  const lyrics = data?.lyrics ?? null;
  if (!lyrics) {
    return (
      <div className={cn("space-y-3 p-2 text-sm text-muted", className)}>
        <p className="text-base font-semibold text-fg">No lyrics for this song</p>
        <p>{track.source === "local" && !localLookup
          ? "This file has no lyrics in its tags."
          : data?.lookup === false ? "This server doesn't look up lyrics." : "It may be instrumental, or nobody has added its lyrics yet."}</p>
        {track.source === "local" && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] p-3">
            <span className="text-xs">Look up lyrics for local files online (sends the title and artist to OpenFy&apos;s server and LRCLIB)</span>
            <Switch checked={localLookup} onChange={setLocalLookup} label="Look up lyrics for local files online" />
          </div>
        )}
        {canTranscribe(track) ? <TranscribePanel track={track} onDone={() => void mutate()} />
          : (track.source === "youtube" || track.source === "audius") && <p className="text-xs">AI transcription works for your local files and songs uploaded to OpenFy. {track.source === "youtube" ? "YouTube doesn't let apps use its audio." : "Audius streams can't be read by OpenFy's pages."}</p>}
      </div>
    );
  }
  if (lyrics.instrumental) {
    return <div className={cn("flex items-center gap-2 p-2 text-base font-semibold text-muted", className)}><Music2 className="size-5" />Instrumental</div>;
  }
  return <LyricsBody key={track.key} track={track} lyrics={lyrics} variant={variant} className={className} onRemoveTranscript={() => { deleteTranscript(track.id); void mutate(); }} />;
}

function LyricsSkeleton({ variant }: { variant: "panel" | "stage" }) {
  const widths = ["w-3/4", "w-2/3", "w-5/6", "w-1/2", "w-3/5", "w-4/5"];
  return (
    <div className="space-y-4 p-2" aria-label="Loading lyrics">
      {widths.map((w, i) => <Skeleton key={i} className={cn(variant === "stage" ? "h-8" : "h-5", w)} />)}
    </div>
  );
}

function LyricsBody({ track, lyrics, variant, className, onRemoveTranscript }: { track: PlayerTrack; lyrics: LyricsDTO; variant: "panel" | "stage"; className?: string; onRemoveTranscript?: () => void }) {
  const seek = usePlayer((s) => s.seek);
  const external = isExternal(track);
  const trackSec = track.durationMs / 1000;
  // Timed lyrics made for a different recording (e.g. a music video with an intro) drift; show
  // them untimed unless the listener asks for the timing anyway.
  const mismatch = !!lyrics.synced && !!lyrics.durationSec && trackSec > 0 ? Math.round(trackSec - lyrics.durationSec) : 0;
  const [forceTimed, setForceTimed] = useState(false);
  const timed = !!lyrics.synced && (Math.abs(mismatch) <= 3 || forceTimed);
  const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(Number(readLocal(offsetKey(track.id))) || 0), [track.id]);
  const changeOffset = (ms: number) => {
    const v = Math.max(-10_000, Math.min(10_000, Math.round(ms / 100) * 100));
    setOffset(v);
    writeLocal(offsetKey(track.id), v ? String(v) : null);
  };

  const lines = useMemo<LyricLine[]>(() => (timed ? lyrics.synced! : (lyrics.plain ?? "").split("\n").map((text) => ({ timeMs: -1, text }))), [timed, lyrics]);
  const [active, setActive] = useState(-1);
  const [follow, setFollow] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const resume = useRef<ReturnType<typeof setTimeout> | null>(null);

  usePlaybackFrames(
    useCallback((ms: number) => {
      if (!timed) return;
      const i = activeLineIndex(lines, ms + offset);
      setActive((prev) => (prev === i ? prev : i));
    }, [timed, lines, offset]),
    external,
  );

  const scrollToActive = useCallback((smooth: boolean) => {
    const el = box.current;
    const line = el?.querySelector<HTMLElement>(`[data-line="${Math.max(0, active)}"]`);
    if (!el || !line) return;
    el.scrollTo({ top: line.offsetTop - el.clientHeight * 0.38 + line.clientHeight / 2, behavior: smooth ? "smooth" : "auto" });
  }, [active]);
  useEffect(() => { if (timed && follow) scrollToActive(true); }, [active, follow, timed, scrollToActive]);
  useEffect(() => () => { if (resume.current) clearTimeout(resume.current); }, []);

  // Scrolling by hand pauses following for a few seconds.
  const userScrolled = () => {
    if (!timed) return;
    setFollow(false);
    if (resume.current) clearTimeout(resume.current);
    resume.current = setTimeout(() => setFollow(true), 8000);
  };

  const stage = variant === "stage";
  return (
    <div className={cn("relative flex min-h-0 flex-col", stage && "@container", className)}>
      <div
        ref={box}
        onWheel={userScrolled}
        onTouchMove={userScrolled}
        className={cn("relative min-h-0 flex-1 overflow-y-auto overscroll-contain", stage ? "no-scrollbar px-1 py-[30vh]" : "px-1 py-2")}
        style={stage ? { maskImage: "linear-gradient(transparent, #000 18%, #000 78%, transparent)" } : undefined}
      >
        {lines.map((l, i) => {
          const state = !timed ? "plain" : i === active ? "now" : i < active ? "past" : "next";
          const body = l.text || (timed ? "♪" : " ");
          const cls = cn(
            "block w-full whitespace-pre-wrap text-left font-bold tracking-tight transition-[color,opacity,transform] duration-300",
            stage ? "py-2 text-2xl leading-snug @md:text-3xl @2xl:text-4xl" : "py-1.5 text-lg leading-snug",
            state === "plain" && (l.text ? "text-fg/90" : "h-4"),
            state === "now" && "scale-[1.02] text-fg",
            state === "past" && "text-fg/35",
            state === "next" && "text-fg/55 hover:text-fg/80",
            timed && "origin-left cursor-pointer",
          );
          return timed ? (
            <button key={i} data-line={i} className={cls} onClick={() => { seek(Math.max(0, (l.timeMs - offset) / 1000)); setFollow(true); }} aria-current={state === "now" ? "true" : undefined}>{body}</button>
          ) : (
            <p key={i} data-line={i} className={cls}>{body}</p>
          );
        })}
      </div>
      {timed && !follow && (
        <button onClick={() => { setFollow(true); scrollToActive(true); }} className="absolute bottom-14 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-fg px-3 py-1.5 text-xs font-semibold text-bg shadow-lg">
          <Crosshair className="size-3.5" />Back to the current line
        </button>
      )}
      <div className={cn("flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-[11px] text-muted", stage && "mx-auto w-full max-w-2xl")}>
        <span className="inline-flex items-center gap-1.5">
          {ATTRIBUTION[lyrics.source]}
          {lyrics.source === "transcription" && onRemoveTranscript && (
            <button className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 hover:bg-white/10 hover:text-fg" onClick={() => { if (confirm("Remove this transcription from this device?")) onRemoveTranscript(); }}><Trash2 className="size-3" />Remove</button>
          )}
        </span>
        {timed && (
          <span className="inline-flex items-center gap-1" aria-label="Lyrics timing">
            <button className="grid size-6 place-items-center rounded-full hover:bg-white/10 hover:text-fg" aria-label="Show lyrics earlier" onClick={() => changeOffset(offset + 500)}><Minus className="size-3" /></button>
            <span className="min-w-20 text-center tabular-nums" title="Timing adjustment for this song">{offset === 0 ? "Timing" : `${Math.abs(offset / 1000).toFixed(1)} s ${offset > 0 ? "earlier" : "later"}`}</span>
            <button className="grid size-6 place-items-center rounded-full hover:bg-white/10 hover:text-fg" aria-label="Show lyrics later" onClick={() => changeOffset(offset - 500)}><Plus className="size-3" /></button>
          </span>
        )}
        {!!lyrics.synced && Math.abs(mismatch) > 3 && (
          <button className="underline-offset-2 hover:text-fg hover:underline" onClick={() => setForceTimed(!forceTimed)}>
            {forceTimed ? "Show without timing" : `Timed for a version ${Math.abs(mismatch)} s ${mismatch > 0 ? "shorter" : "longer"} — use timing anyway`}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * The current and next lines of timed lyrics, for small spaces (the phone player strip). Shows
 * `fallback` when the song has no timed lyrics that fit this recording.
 */
export function LyricsTicker({ track, className, fallback = null }: { track: PlayerTrack | null; className?: string; fallback?: React.ReactNode }) {
  const { data } = useLyrics(track);
  const lyrics = data?.lyrics ?? null;
  const trackSec = (track?.durationMs ?? 0) / 1000;
  const fits = !!lyrics?.synced && (!lyrics.durationSec || trackSec <= 0 || Math.abs(trackSec - lyrics.durationSec) <= 3);
  const lines = fits ? lyrics!.synced! : null;
  const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(track ? Number(readLocal(offsetKey(track.id))) || 0 : 0), [track]);
  const [active, setActive] = useState(-1);
  usePlaybackFrames(
    useCallback((ms: number) => {
      if (!lines) return;
      const i = activeLineIndex(lines, ms + offset);
      setActive((prev) => (prev === i ? prev : i));
    }, [lines, offset]),
    isExternal(track),
  );
  if (!track || !lines) return <>{fallback}</>;
  const now = lines[active]?.text.trim();
  const next = lines.slice(active + 1).find((l) => l.text.trim())?.text.trim();
  return (
    <div className={cn("space-y-1", className)} aria-live="off">
      <p key={active} className="line-clamp-3 animate-rise text-[15px] font-bold leading-snug">{now || "♪"}</p>
      {next && <p className="line-clamp-2 text-sm leading-snug text-muted">{next}</p>}
    </div>
  );
}

/** Lyrics transcription with a speech model on the listener's device (local files, OpenFy uploads). */
function TranscribePanel({ track, onDone }: { track: PlayerTrack; onDone: () => void }) {
  const job = useTranscription();
  const [language, setLanguage] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const mine = job.trackId === track.id;
  const running = job.status === "preparing" || job.status === "loading" || job.status === "transcribing";
  useEffect(() => { if (mine && job.status === "done") onDone(); }, [mine, job.status, onDone]);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  const pct = job.total ? Math.min(100, Math.round((job.loaded / job.total) * 100)) : 0;
  const elapsed = Math.max(0, Math.round((now - job.startedAt) / 1000));
  return (
    <div className="space-y-3 rounded-xl bg-white/[0.04] p-3">
      <div className="flex gap-2.5">
        <Wand2 className="mt-0.5 size-4 shrink-0 text-accent" />
        <div className="space-y-1">
          <p className="font-semibold text-fg">Transcribe the lyrics with AI</p>
          <p className="text-xs">A speech-recognition model (Whisper) runs on your device, so the audio never leaves it. The model downloads once from Hugging Face (about 80–200 MB). It can take a few minutes, and the result may contain mistakes. It&apos;s kept on this device.</p>
        </div>
      </div>
      {mine && running ? (
        <div className="space-y-2" role="status">
          <p className="text-xs tabular-nums">
            {job.status === "preparing" ? "Reading the audio…" : job.status === "loading" ? (job.total ? `Downloading the model… ${pct}%` : "Loading the model…") : `Listening to the song… ${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`}
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className={cn("h-full rounded-full bg-accent transition-[width] duration-300", job.status !== "loading" && "w-1/3 animate-pulse")} style={job.status === "loading" ? { width: `${pct}%` } : undefined} />
          </div>
          <Button size="sm" variant="ghost" onClick={job.cancel}>Cancel</Button>
        </div>
      ) : running ? (
        <p className="text-xs">Another song is being transcribed. Wait for it to finish, or open it and cancel.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Language of the song" value={language} onChange={(e) => setLanguage(e.target.value)} className="h-8 rounded-lg bg-white/[0.06] px-2 text-xs ring-1 ring-line [&>option]:bg-surface">
            {TRANSCRIBE_LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
          <Button size="sm" variant="secondary" icon={<Wand2 className="size-4" />} onClick={() => void job.start(track, language)}>Transcribe</Button>
        </div>
      )}
      {mine && job.status === "error" && <p className="text-xs text-danger">{job.error}</p>}
    </div>
  );
}
