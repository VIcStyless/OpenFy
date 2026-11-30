# SPDX-License-Identifier: AGPL-3.0-only
# Single-machine image for Fly.io: web + realtime + embedded PostgreSQL on a volume.
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

FROM base AS build
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY . .
RUN pnpm install --frozen-lockfile && pnpm db:generate
ARG NEXT_PUBLIC_REALTIME_URL
ENV NEXT_PUBLIC_REALTIME_URL=$NEXT_PUBLIC_REALTIME_URL NEXT_TELEMETRY_DISABLED=1
RUN pnpm build
# Render the original CC0 demo catalog once, at build time.
RUN STORAGE_DIR=/app/storage-seed pnpm audio:generate
# Trim what the runtime doesn't need: Next's build cache and the musl SWC binary (image is glibc).
RUN rm -rf apps/web/.next/cache node_modules/.pnpm/@next+swc-linux-x64-musl*

FROM base AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app /app
EXPOSE 3000 4001
CMD ["node", "scripts/fly-start.mjs"]
