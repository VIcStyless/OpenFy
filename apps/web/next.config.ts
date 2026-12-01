// SPDX-License-Identifier: AGPL-3.0-only
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

// Load the monorepo root .env so every app shares one configuration file.
const rootEnv = join(__dirname, "../../.env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const realtime = process.env.NEXT_PUBLIC_REALTIME_URL ?? "http://localhost:4001";
const realtimeWs = realtime.replace(/^http/, "ws");
const dev = process.env.NODE_ENV !== "production";

// Official embedded players for YouTube / SoundCloud items (audio never touches our servers).
const embedScripts = "https://www.youtube.com https://s.ytimg.com https://w.soundcloud.com";
const embedFrames = "https://www.youtube-nocookie.com https://www.youtube.com https://w.soundcloud.com";
// Audius artwork and audio are served by its decentralized content nodes, whose hostnames vary
// (operators run their own domains), so images and media allow any HTTPS origin. Neither can
// execute code; scripts, frames and API calls stay restricted.
const embedImages = "https:";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} ${embedScripts}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${embedImages}`,
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${realtime} ${realtimeWs}${dev ? " ws: http://localhost:*" : ""}`,
  `frame-src 'self' about: ${embedFrames}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  reactStrictMode: true,
  // Type safety is enforced by `tsc` (pnpm typecheck); the project does not ship an ESLint config.
  eslint: { ignoreDuringBuilds: true },
  poweredByHeader: false,
  transpilePackages: ["@openfy/shared", "@openfy/audio-engine", "@openfy/plugins", "@openfy/database"],
  serverExternalPackages: ["@prisma/client", ".prisma/client"],
  env: { NEXT_PUBLIC_REALTIME_URL: realtime },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default config;
