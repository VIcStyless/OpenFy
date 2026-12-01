// SPDX-License-Identifier: AGPL-3.0-only
// Server-only configuration. Never import this from client components.
import "server-only";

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
};
