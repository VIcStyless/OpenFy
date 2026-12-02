// SPDX-License-Identifier: AGPL-3.0-only
// Server-only configuration. Never import this from client components.
import "server-only";
import { tmpdir } from "node:os";
import { join } from "node:path";

function num(v: string | undefined, d: number) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
}

export const env = {
  appUrl: process.env.APP_URL ?? "http://localhost:3000",
  isProd: process.env.NODE_ENV === "production",
  realtimeSecret: process.env.REALTIME_SECRET ?? "",
  storageDriver: (process.env.STORAGE_DRIVER ?? "local") as "local" | "s3",
  storageDir: process.env.STORAGE_DIR ?? "./storage",
  s3: {
    endpoint: process.env.S3_ENDPOINT ?? "",
    region: process.env.S3_REGION ?? "auto",
    bucket: process.env.S3_BUCKET ?? "",
    accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
  },
  maxUploadBytes: num(process.env.MAX_UPLOAD_MB, 100) * 1024 * 1024,
  allowRegistration: process.env.ALLOW_REGISTRATION !== "0",
  paymentsProvider: process.env.PAYMENTS_PROVIDER ?? "demo",
  /** Optional YouTube Data API v3 key: enables YouTube search on the YouTube & SoundCloud page. */
  youtubeApiKey: process.env.YOUTUBE_API_KEY ?? "",
  /** Where lyrics for songs without artist-provided lyrics come from: "lrclib" (default) or "none". */
  lyricsProvider: (process.env.LYRICS_PROVIDER === "none" ? "none" : "lrclib") as "lrclib" | "none",
  /**
   * Audius (independent artists) next to YouTube Music: "optional" (default: off unless a listener
   * turns it on in Settings), "on" (on unless they turn it off) or "off" (not offered). Without a
   * YouTube key Audius is always on, since it's then the only world-catalog source.
   */
  audiusMode: (process.env.AUDIUS === "on" || process.env.AUDIUS === "off" ? process.env.AUDIUS : "optional") as "optional" | "on" | "off",
  /**
   * SoundCloud's official API (search, creators, related tracks; listeners can connect their own
   * account). Needs an app registered at soundcloud.com/you/apps (an Artist Pro subscription is
   * required to register). Without it, SoundCloud links still play in SoundCloud's official player.
   */
  soundcloud: {
    clientId: process.env.SOUNDCLOUD_CLIENT_ID ?? "",
    clientSecret: process.env.SOUNDCLOUD_CLIENT_SECRET ?? "",
    /** Must match the redirect URI registered for the app exactly. */
    redirectUri: process.env.SOUNDCLOUD_REDIRECT_URI || `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/api/v1/soundcloud/callback`,
    /** Only for tests against a local stand-in of the API; production always uses SoundCloud's hosts. */
    apiBase: (!process.env.NODE_ENV || process.env.NODE_ENV !== "production") && process.env.SOUNDCLOUD_API_URL ? process.env.SOUNDCLOUD_API_URL : "https://api.soundcloud.com",
    authBase: (!process.env.NODE_ENV || process.env.NODE_ENV !== "production") && process.env.SOUNDCLOUD_AUTH_URL ? process.env.SOUNDCLOUD_AUTH_URL : "https://secure.soundcloud.com",
  },
  /** Keeps limited provider answers (YouTube searches, genre charts) and the daily search count across restarts. */
  cacheDir: process.env.CACHE_DIR || join(tmpdir(), "openfy-cache"),
  /**
   * Optional music assistant built on Claude (Anthropic API). On when ANTHROPIC_API_KEY is set,
   * unless AI_ASSISTANT=off. Messages are capped per listener and for the whole server per day.
   */
  ai: {
    enabled: process.env.AI_ASSISTANT !== "off" && !!process.env.ANTHROPIC_API_KEY,
    model: process.env.AI_MODEL || "claude-opus-5-5",
    effort: (["low", "medium", "high", "xhigh", "max"].includes(process.env.AI_EFFORT ?? "") ? process.env.AI_EFFORT : "medium") as "low" | "medium" | "high" | "xhigh" | "max",
    perUserPerDay: num(process.env.AI_MESSAGES_PER_USER_PER_DAY, 20),
    perDay: num(process.env.AI_MESSAGES_PER_DAY, 300),
  },
};
