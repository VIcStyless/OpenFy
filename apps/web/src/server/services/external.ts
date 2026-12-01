// SPDX-License-Identifier: AGPL-3.0-only
// YouTube / SoundCloud metadata via their public oEmbed endpoints (and the YouTube Data API for
// optional search). Only metadata is fetched: audio is never downloaded or proxied — playback
// happens in the providers' official embedded players in the browser.
import "server-only";
import type { ExternalTrack } from "@openfy/database";
import { cleanSoundCloudTitle, parseExternalUrl, soundCloudTrackFromEmbed, type ExternalItemDTO, type ExternalProvider } from "@openfy/shared";
import { env } from "../env";
import { ApiError, badRequest } from "../http";
import { resolveAudius } from "./world";

export const toExternal = (r: ExternalTrack): ExternalItemDTO => ({
  id: r.id, provider: r.provider as ExternalProvider, externalId: r.externalId, url: r.url, title: r.title, author: r.author, thumbnailUrl: r.thumbnailUrl, savedAt: r.createdAt.toISOString(),
});

const UA = "OpenFy (+https://github.com/VIcStyless/OpenFy)";

async function getJson<T>(url: string): Promise<{ status: number; data: T | null }> {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(6000), redirect: "error" });
  if (!res.ok) return { status: res.status, data: null };
  return { status: res.status, data: (await res.json()) as T };
}

/** Follows exactly one redirect of an on.soundcloud.com short link, and only to soundcloud.com. */
async function expandSoundCloudShortLink(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": UA }, redirect: "manual", signal: AbortSignal.timeout(6000) });
  const target = res.headers.get("location");
  const parsed = target ? parseExternalUrl(target) : null;
  if (!parsed || parsed.provider !== "soundcloud" || parsed.short) throw badRequest("That SoundCloud short link doesn't point to a single track.");
  return parsed.url;
}

interface OEmbed { title?: string; author_name?: string; thumbnail_url?: string; html?: string }

export async function resolveExternal(input: string): Promise<ExternalItemDTO> {
  const parsed = parseExternalUrl(input);
  if (!parsed) throw badRequest("Paste a link to a single YouTube, YouTube Music, SoundCloud or Audius track. Playlists, channels and profiles aren't supported.");
  try {
    if (parsed.provider === "youtube") {
      const { status, data } = await getJson<OEmbed>(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${parsed.videoId}`)}`);
      if (status === 401 || status === 403) throw badRequest("The owner of this video doesn't allow it to be played on other sites.");
      if (!data) throw new ApiError(404, "That video doesn't exist or is private.", "not_found");
      return {
        id: null, provider: "youtube", externalId: parsed.videoId, url: parsed.url,
        title: (data.title ?? "Untitled").slice(0, 300), author: (data.author_name ?? "YouTube").slice(0, 200),
        thumbnailUrl: `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`,
      };
    }
    if (parsed.provider === "audius") {
      const t = await resolveAudius(parsed.url);
      return { id: null, provider: "audius", externalId: t.id, url: t.url, title: t.title, author: t.artist, thumbnailUrl: t.artworkUrl };
    }
    const page = parsed.short ? await expandSoundCloudShortLink(parsed.url) : parsed.url;
    const { status, data } = await getJson<OEmbed>(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(page)}`);
    if (!data) throw new ApiError(status === 403 ? 400 : 404, status === 403 ? "This track can't be embedded." : "That SoundCloud track doesn't exist or is private.", "not_found");
    const track = soundCloudTrackFromEmbed(data.html ?? "");
    if (!track) throw badRequest("Only single SoundCloud tracks are supported, not sets or playlists.");
    const thumb = data.thumbnail_url && /^https:\/\/[a-z0-9-]+\.sndcdn\.com\//.test(data.thumbnail_url) ? data.thumbnail_url : "";
    const author = (data.author_name ?? "SoundCloud").slice(0, 200);
    return { id: null, provider: "soundcloud", externalId: track, url: page, title: cleanSoundCloudTitle(data.title ?? "Untitled", author).slice(0, 300), author, thumbnailUrl: thumb };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(502, "Couldn't reach the provider. Try again in a moment.", "upstream");
  }
}

// ── YouTube search (optional, needs YOUTUBE_API_KEY) ─────────────
const cache = new Map<string, { at: number; items: ExternalItemDTO[] }>();
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

interface YtSearch { items?: { id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string } }[] }

export async function searchYouTube(q: string): Promise<ExternalItemDTO[]> {
  if (!env.youtubeApiKey) throw new ApiError(501, "YouTube search isn't configured on this server.", "not_configured");
  const key = q.trim().toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.items;
  const params = new URLSearchParams({ part: "snippet", type: "video", videoEmbeddable: "true", videoCategoryId: "10", maxResults: "12", q: q.trim(), key: env.youtubeApiKey });
  let res: Response;
  try {
    res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, { signal: AbortSignal.timeout(8000) });
  } catch {
    throw new ApiError(502, "Couldn't reach YouTube. Try again in a moment.", "upstream");
  }
  if (!res.ok) throw new ApiError(502, res.status === 403 ? "YouTube search quota reached for today." : "YouTube search failed.", "upstream");
  const data = (await res.json()) as YtSearch;
  const items: ExternalItemDTO[] = (data.items ?? [])
    .filter((i) => i.id?.videoId && /^[A-Za-z0-9_-]{11}$/.test(i.id.videoId))
    .map((i) => ({
      id: null, provider: "youtube" as const, externalId: i.id!.videoId!, url: `https://www.youtube.com/watch?v=${i.id!.videoId}`,
      title: decode(i.snippet?.title ?? "Untitled"), author: decode(i.snippet?.channelTitle ?? "YouTube"), thumbnailUrl: `https://i.ytimg.com/vi/${i.id!.videoId}/hqdefault.jpg`,
    }));
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), items });
  return items;
}
