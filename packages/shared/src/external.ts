// SPDX-License-Identifier: AGPL-3.0-only
// YouTube / YouTube Music / SoundCloud / Audius links. OpenFy never downloads, proxies or extracts
// audio from YouTube or SoundCloud: those items play in each provider's official embedded player.
// Audius is an open music network whose public API offers streaming to third-party apps; its
// tracks stream straight from the Audius network to the browser.

export type ExternalProvider = "youtube" | "soundcloud" | "audius";
/** Providers played through an official embedded player (the rest go through OpenFy's engine). */
export type EmbedProvider = "youtube" | "soundcloud";

export interface ExternalItemDTO {
  /** Id of the saved row, or null for an item that was only resolved. */
  id: string | null;
  provider: ExternalProvider;
  /** YouTube video id, the SoundCloud API track URL (https://api.soundcloud.com/tracks/123) or the Audius track id. */
  externalId: string;
  /** Public page on the provider (shown as "Open on …"). */
  url: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  savedAt?: string;
}

export const PROVIDER_LABEL: Record<ExternalProvider, string> = { youtube: "YouTube", soundcloud: "SoundCloud", audius: "Audius" };

export type ParsedExternal =
  | { provider: "youtube"; videoId: string; url: string }
  | { provider: "soundcloud"; url: string; short: boolean }
  | { provider: "audius"; url: string };

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"]);
const SC_HOSTS = new Set(["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"]);
const AUDIUS_RESERVED = new Set(["trending", "explore", "feed", "search", "settings", "library", "messages", "upload", "signin", "signup", "app", "legal", "notifications", "dashboard", "rewards", "payandearn", "coins", "favorites", "history", "purchases", "sales", "withdrawals", "check", "oauth", "embed"]);

/**
 * Parses a YouTube, YouTube Music, SoundCloud or Audius link to a single track/video.
 * Returns null for anything else (other hosts, playlists, channels, profiles).
 */
export function parseExternalUrl(input: string): ParsedExternal | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase();
  const parts = u.pathname.split("/").filter(Boolean);

  if (host === "youtu.be") {
    const id = parts[0] ?? "";
    return YT_ID.test(id) ? { provider: "youtube", videoId: id, url: `https://www.youtube.com/watch?v=${id}` } : null;
  }
  if (YT_HOSTS.has(host)) {
    let id = "";
    if (parts[0] === "watch") id = u.searchParams.get("v") ?? "";
    else if (["shorts", "embed", "live", "v"].includes(parts[0] ?? "")) id = parts[1] ?? "";
    if (!YT_ID.test(id)) return null;
    return { provider: "youtube", videoId: id, url: host === "music.youtube.com" ? `https://music.youtube.com/watch?v=${id}` : `https://www.youtube.com/watch?v=${id}` };
  }
  if (host === "on.soundcloud.com") {
    // Share short links redirect to soundcloud.com; the server follows exactly one redirect.
    return parts.length === 1 && /^[A-Za-z0-9]+$/.test(parts[0]!) ? { provider: "soundcloud", url: `https://on.soundcloud.com/${parts[0]}`, short: true } : null;
  }
  if (SC_HOSTS.has(host)) {
    // soundcloud.com/<artist>/<track> — reject sets, profiles and reserved pages.
    if (parts.length !== 2 || parts[1] === "sets" || ["discover", "search", "stream", "you", "charts", "upload", "pages"].includes(parts[0]!)) return null;
    if (!parts.every((p) => /^[A-Za-z0-9_-]+$/.test(p))) return null;
    return { provider: "soundcloud", url: `https://soundcloud.com/${parts[0]}/${parts[1]}`, short: false };
  }
  if (host === "audius.co" || host === "www.audius.co") {
    // audius.co/<handle>/<track-slug> — playlists/albums have three segments and are rejected.
    if (parts.length !== 2 || AUDIUS_RESERVED.has(parts[0]!.toLowerCase())) return null;
    if (!/^[A-Za-z0-9_.]+$/.test(parts[0]!) || !/^[A-Za-z0-9_.%-]+$/.test(parts[1]!)) return null;
    return { provider: "audius", url: `https://audius.co/${parts[0]}/${parts[1]}` };
  }
  return null;
}

/** SoundCloud oEmbed titles look like "Track by Artist": strip the redundant suffix. */
export function cleanSoundCloudTitle(title: string, author: string): string {
  const suffix = ` by ${author}`;
  return author && title.endsWith(suffix) ? title.slice(0, -suffix.length) : title;
}

/** Extracts the API track URL from a SoundCloud oEmbed iframe; null for sets/playlists. */
export function soundCloudTrackFromEmbed(html: string): string | null {
  const src = /src="([^"]+)"/.exec(html)?.[1];
  if (!src) return null;
  try {
    const inner = new URL(src.replace(/&amp;/g, "&")).searchParams.get("url") ?? "";
    const m = /^https:\/\/api\.soundcloud\.com\/tracks\/(\d+)$/.exec(decodeURIComponent(inner).split("?")[0]!);
    return m ? `https://api.soundcloud.com/tracks/${m[1]}` : null;
  } catch {
    return null;
  }
}
