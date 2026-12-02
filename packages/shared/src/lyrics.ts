// SPDX-License-Identifier: AGPL-3.0-only
// Lyrics: LRC parsing (timestamped lines), line lookup by playback position, and the query
// clean-up used to find lyrics for songs from any source.

export interface LyricLine {
  /** Start of the line, in milliseconds from the beginning of the track. */
  timeMs: number;
  /** Text of the line; empty for an instrumental break. */
  text: string;
}

export interface LyricsDTO {
  /** "openfy": entered by the artist; "lrclib": the open LRCLIB database; "file": embedded in a local file's tags. */
  /** "transcription": made on the listener's device by a speech-recognition model (may contain mistakes). */
  source: "openfy" | "lrclib" | "file" | "transcription";
  /** Timestamped lines, when the source has them. */
  synced: LyricLine[] | null;
  /** Plain text (always present when `synced` is, unless the song is instrumental). */
  plain: string | null;
  instrumental: boolean;
  /** Length of the recording the lyrics were timed against, when known (to detect mismatched versions). */
  durationSec: number | null;
}

const LEADING_TAG = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
const WORD_TAG = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

/** True when the text contains at least one LRC timestamp at the start of a line. */
export const isSyncedLrc = (text: string) => /^\s*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/m.test(text);

/**
 * Parses LRC lyrics: `[mm:ss.xx]text`, several timestamps per line, `[offset:±ms]`, and enhanced
 * LRC word timings (`<mm:ss.xx>`, removed). Metadata tags (`[ar:…]`) and untimed lines are skipped.
 * Lines come back sorted by time.
 */
export function parseLrc(input: string): LyricLine[] {
  let offset = 0;
  const out: LyricLine[] = [];
  for (const raw of input.replace(/\r\n?/g, "\n").split("\n")) {
    let rest = raw.trim();
    const off = /^\[offset:\s*([+-]?\d+)\s*\]$/i.exec(rest);
    if (off) {
      offset = Number(off[1]);
      continue;
    }
    const times: number[] = [];
    for (let m = LEADING_TAG.exec(rest); m; m = LEADING_TAG.exec(rest)) {
      const frac = m[3] ? Number(m[3].padEnd(3, "0")) : 0;
      times.push((Number(m[1]) * 60 + Number(m[2])) * 1000 + frac);
      rest = rest.slice(m[0].length);
    }
    if (!times.length) continue;
    const text = rest.replace(WORD_TAG, "").replace(/\s+/g, " ").trim();
    // A positive offset shifts the lyrics earlier.
    for (const t of times) out.push({ timeMs: Math.max(0, t - offset), text });
  }
  return out.sort((a, b) => a.timeMs - b.timeMs);
}

/** Plain text of timestamped lyrics (timestamps and metadata removed). */
export const lrcToPlain = (input: string) =>
  parseLrc(input).map((l) => l.text).join("\n").replace(/\n{3,}/g, "\n\n").trim();

/** Index of the line being sung at `positionMs` (−1 before the first line). Binary search. */
export function activeLineIndex(lines: readonly LyricLine[], positionMs: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid]!.timeMs <= positionMs) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/** Builds the DTO for lyrics text that may or may not be timestamped. */
export function lyricsFromText(text: string, source: LyricsDTO["source"], durationSec: number | null = null): LyricsDTO | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (isSyncedLrc(trimmed)) {
    const synced = parseLrc(trimmed);
    if (synced.length) return { source, synced, plain: lrcToPlain(trimmed), instrumental: false, durationSec };
  }
  return { source, synced: null, plain: trimmed, instrumental: false, durationSec };
}

/** Song title without "(feat. …)", "- Remastered 2011" and similar suffixes, for lyrics lookups. */
export function lyricsQueryTitle(title: string): string {
  return title
    .replace(/\s*[([](?:feat\.?|ft\.?|featuring|with|prod\.?|prod\. by)\s[^)\]]*[)\]]/gi, "")
    .replace(/\s*[([][^)\]]*\b(?:remaster(?:ed)?|remix(?:ed)?\s+\d{4}|mono|stereo|single version|radio edit)\b[^)\]]*[)\]]/gi, "")
    .replace(/\s+-\s+(?:\d{4}\s+)?(?:remaster(?:ed)?|single version|radio edit|mono|stereo)\b.*$/i, "")
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s.+$/i, "")
    .replace(/\s+/g, " ")
    .trim() || title.trim();
}

/** First credited artist of "A ft B, C" / "A & B" / "A feat. B" / "A, B". */
export function primaryArtist(artist: string): string {
  const first = artist.split(/\s*(?:,|;|&|\+|\s(?:feat\.?|ft\.?|featuring|x)\s)\s*/i)[0]?.trim();
  return first || artist.trim();
}

// ── automatic transcription ──────────────────────────────────────────────

/** A piece of speech-recognition output (Whisper via transformers.js): seconds from the start. */
export interface TranscriptChunk { timestamp: [number, number | null]; text: string }

// What speech models write over instrumental passages or invent at the end of a recording.
const NOISE = [
  /^[\s♪♫🎵🎶.,…\-–—*~]*$/u,
  /^[\s(\[]*(m[uú]sica|music|instrumental|applause|aplausos|risas|laughter|silence|silencio|intro|outro|coro|chorus|inaudible)[\s)\]]*[.!]?$/iu,
  /subt[ií]tulos|amara\.org|subtitles by|thanks? for watching|gracias por ver|suscr[ií]bete|subscribe to/iu,
];
const clean = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s♪♫🎵🎶]+|[\s♪♫🎵🎶]+$/gu, "").trim();

/**
 * Timed lyric lines from speech-recognition chunks: drops noise markers and invented credits,
 * splits long chunks at sentence ends, and collapses a line repeated more than twice in a row
 * (a common loop on sustained notes). Lines keep their chunk's start time.
 */
export function transcriptToLines(chunks: readonly TranscriptChunk[]): LyricLine[] {
  const out: LyricLine[] = [];
  let repeats = 0;
  for (const c of chunks) {
    const start = c.timestamp?.[0];
    if (typeof start !== "number" || !Number.isFinite(start) || start < 0) continue;
    const end = typeof c.timestamp[1] === "number" ? c.timestamp[1] : null;
    const text = clean(c.text ?? "");
    if (!text || NOISE.some((r) => r.test(text))) continue;
    // Long chunks: one line per sentence, spread over the chunk's time.
    const parts = text.length > 70 ? text.split(/(?<=[.!?¡¿…])\s+/).map(clean).filter(Boolean) : [text];
    const span = end !== null && end > start ? end - start : 0;
    parts.forEach((part, i) => {
      const prev = out.at(-1);
      if (prev && prev.text.toLowerCase() === part.toLowerCase()) {
        if (++repeats >= 2) return;
      } else repeats = 0;
      out.push({ timeMs: Math.round((start + (span * i) / parts.length) * 1000), text: part });
    });
  }
  return out.sort((a, b) => a.timeMs - b.timeMs);
}
