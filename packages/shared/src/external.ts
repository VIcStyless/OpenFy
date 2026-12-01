// SPDX-License-Identifier: AGPL-3.0-only
// YouTube / YouTube Music / SoundCloud links. OpenFy never downloads, proxies or extracts audio
// from these services: items play in each provider's official embedded player.

export type ExternalProvider = "youtube" | "soundcloud";

export interface ExternalItemDTO {
  /** Id of the saved row, or null for an item that was only resolved. */
  id: string | null;
  provider: ExternalProvider;
  /** YouTube video id, or the SoundCloud API track URL (https://api.soundcloud.com/tracks/123). */
  externalId: string;
  /** Public page on the provider (shown as "Open on …"). */
  url: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  savedAt?: string;
}

export const PROVIDER_LABEL: Record<ExternalProvider, string> = { youtube: "YouTube", soundcloud: "SoundCloud" };

export type ParsedExternal =
  | { provider: "youtube"; videoId: string; url: string }
  | { provider: "soundcloud"; url: string; short: boolean };

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"]);
const SC_HOSTS = new Set(["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"]);

/**
 * Parses a YouTube, YouTube Music or SoundCloud link to a single track/video.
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
