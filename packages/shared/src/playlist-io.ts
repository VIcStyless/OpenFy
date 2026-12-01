// SPDX-License-Identifier: AGPL-3.0-only
// Playlist export (M3U, XSPF, CSV, OpenFy JSON) and import parsing. Pure functions: the server
// resolves the parsed lines to songs.

import { parseExternalUrl } from "./external";

export interface ExportItem {
  title: string;
  artist: string;
  album: string | null;
  durationMs: number;
  /** Where the song can be played: an OpenFy stream URL, or the provider's page. */
  url: string;
  ref: { kind: "catalog"; trackId: string } | { kind: "world"; provider: "audius" | "youtube"; id: string };
}

export interface ExportPlaylist { title: string; description: string; items: ExportItem[] }

export type ExportFormat = "m3u" | "xspf" | "csv" | "json";
export const EXPORT_FORMATS: { id: ExportFormat; label: string; ext: string; mime: string }[] = [
  { id: "m3u", label: "M3U (media players)", ext: "m3u8", mime: "audio/x-mpegurl" },
  { id: "xspf", label: "XSPF (VLC, open format)", ext: "xspf", mime: "application/xspf+xml" },
  { id: "csv", label: "CSV (spreadsheets, other services)", ext: "csv", mime: "text/csv" },
  { id: "json", label: "OpenFy JSON (re-import, backup)", ext: "json", mime: "application/json" },
];

const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const xml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
const csvCell = (s: string | number) => {
  const v = String(s);
  // Quote when needed; neutralise spreadsheet formula injection (=, +, -, @ at the start).
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) || safe !== v ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function exportPlaylist(p: ExportPlaylist, format: ExportFormat): string {
  switch (format) {
    case "m3u":
      return [
        "#EXTM3U",
        `#PLAYLIST:${oneLine(p.title)}`,
        ...p.items.flatMap((i) => [`#EXTINF:${Math.round(i.durationMs / 1000) || -1},${oneLine(i.artist)} - ${oneLine(i.title)}`, i.url]),
        "",
      ].join("\n");
    case "xspf":
      return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<playlist version="1" xmlns="http://xspf.org/ns/0/">',
        `  <title>${xml(p.title)}</title>`,
        p.description ? `  <annotation>${xml(p.description)}</annotation>` : null,
        "  <trackList>",
        ...p.items.map((i) => [
          "    <track>",
          `      <location>${xml(i.url)}</location>`,
          `      <title>${xml(i.title)}</title>`,
          `      <creator>${xml(i.artist)}</creator>`,
          i.album ? `      <album>${xml(i.album)}</album>` : null,
          i.durationMs ? `      <duration>${Math.round(i.durationMs)}</duration>` : null,
          "    </track>",
        ].filter(Boolean).join("\n")),
        "  </trackList>",
        "</playlist>",
        "",
      ].filter((l) => l !== null).join("\n");
    case "csv":
      return [
        ["Title", "Artist", "Album", "Duration (s)", "Source", "URL"].join(","),
        ...p.items.map((i) => [i.title, i.artist, i.album ?? "", Math.round(i.durationMs / 1000), i.ref.kind === "catalog" ? "openfy" : i.ref.provider, i.url].map(csvCell).join(",")),
        "",
      ].join("\r\n");
    case "json":
      return JSON.stringify({
        format: "openfy-playlist",
        version: 1,
        title: p.title,
        description: p.description,
        exportedAt: new Date().toISOString(),
        items: p.items.map((i) => ({ title: i.title, artist: i.artist, album: i.album, durationMs: i.durationMs, url: i.url, ref: i.ref })),
      }, null, 2);
  }
}

// ── import ─────────────────────────────────────────────────────────

/** One line of an imported playlist: an exact reference, or words to search for. */
export type ImportLine =
  | { kind: "catalog"; trackId: string; label: string }
  | { kind: "world"; provider: "audius" | "youtube"; id: string; label: string }
  | { kind: "audius-url"; url: string; label: string }
  | { kind: "search"; artist: string | null; title: string; label: string }
  /** A link to a service OpenFy can't read (e.g. Spotify): reported back as not found. */
  | { kind: "unsupported"; label: string };

export interface ParsedImport { title: string | null; lines: ImportLine[] }

const AUDIUS_PAGE = /^https:\/\/audius\.co\/[^\s/]+\/[^\s/]+$/;

function fromUrl(url: string, label: string): ImportLine | null {
  const ext = parseExternalUrl(url);
  if (ext?.provider === "youtube" && ext.videoId) return { kind: "world", provider: "youtube", id: ext.videoId, label };
  if (AUDIUS_PAGE.test(url)) return { kind: "audius-url", url, label };
  const stream = /\/api\/v1\/tracks\/([A-Za-z0-9]{8,40})\/stream/.exec(url);
  if (stream) return { kind: "catalog", trackId: stream[1]!, label };
  return null;
}

function fromWords(text: string): ImportLine | null {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean || clean.length > 300) return null;
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(clean);
  return m ? { kind: "search", artist: m[1]!.trim(), title: m[2]!.trim(), label: clean } : { kind: "search", artist: null, title: clean, label: clean };
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === "," || c === ";" || c === "\t") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim().replace(/^'(?=[=+\-@])/, ""));
}

/**
 * Parses an imported playlist: OpenFy JSON (exact), M3U/M3U8 (#EXTINF titles and URLs), CSV
 * with a header row (Title/Track name, Artist, URL…), or plain text with one "Artist - Title",
 * title or link per line.
 */
export function parsePlaylistImport(content: string, max = 500): ParsedImport {
  const text = content.replace(/^﻿/, "").trim();
  const lines: ImportLine[] = [];
  const push = (l: ImportLine | null) => { if (l && lines.length < max) lines.push(l); };

  if (text.startsWith("{")) {
    const data = JSON.parse(text) as { format?: string; title?: string; items?: { title?: string; artist?: string; ref?: Record<string, string>; url?: string }[] };
    if (data.format !== "openfy-playlist" || !Array.isArray(data.items)) throw new Error("This JSON file isn't an OpenFy playlist export.");
    for (const it of data.items) {
      const label = `${it.artist ?? ""} - ${it.title ?? ""}`.replace(/^ - /, "");
      const r = it.ref ?? {};
      if (r.kind === "catalog" && typeof r.trackId === "string" && /^[A-Za-z0-9]{8,40}$/.test(r.trackId)) push({ kind: "catalog", trackId: r.trackId, label });
      else if (r.kind === "world" && (r.provider === "audius" || r.provider === "youtube") && typeof r.id === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(r.id)) push({ kind: "world", provider: r.provider, id: r.id, label });
      else push((it.url && fromUrl(it.url, label)) || fromWords(label));
    }
    return { title: typeof data.title === "string" ? data.title.slice(0, 100) : null, lines };
  }

  const rows = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (rows[0]?.toUpperCase().startsWith("#EXTM3U")) {
    let title: string | null = null, pending: string | null = null;
    for (const r of rows) {
      if (r.startsWith("#PLAYLIST:")) title = r.slice(10).trim().slice(0, 100) || null;
      else if (r.startsWith("#EXTINF:")) pending = r.slice(r.indexOf(",") + 1).trim() || null;
      else if (!r.startsWith("#")) {
        push(fromUrl(r, pending ?? r) ?? fromWords(pending ?? r.split(/[\\/]/).pop()!.replace(/\.[a-z0-9]{2,4}$/i, "")));
        pending = null;
      }
    }
    return { title, lines };
  }

  const header = rows[0] ? splitCsvLine(rows[0]).map((h) => h.toLowerCase()) : [];
  const col = (...names: string[]) => header.findIndex((h) => names.some((n) => h === n || h.includes(n)));
  const ti = col("title", "track name", "song", "name"), ai = col("artist"), ui = col("url", "link", "location");
  if (header.length > 1 && ti >= 0) {
    for (const r of rows.slice(1)) {
      const cells = splitCsvLine(r);
      const url = ui >= 0 ? cells[ui] ?? "" : "";
      const label = [ai >= 0 ? cells[ai] : "", cells[ti] ?? ""].filter(Boolean).join(" - ");
      push((url && fromUrl(url, label)) || fromWords(label));
    }
    return { title: null, lines };
  }

  for (const r of rows) push(/^https?:\/\//.test(r) ? fromUrl(r, r) ?? { kind: "unsupported", label: r.slice(0, 200) } : fromWords(r.replace(/^\d+[.)]\s+/, "")));
  return { title: null, lines };
}
