# Environment variables

All services read the single **repository-root `.env`**. `pnpm bootstrap` creates it from `.env.example` with a random `REALTIME_SECRET` and never overwrites an existing file. Never commit `.env`.

| Variable | Default | Used by | Description |
|---|---|---|---|
| `APP_URL` | `http://localhost:3000` | web, realtime | Public URL of the web app. Used for Origin (CSRF) checks and as the realtime CORS origin. |
| `DATABASE_URL` | embedded dev DB on `127.0.0.1:54329` | web, database | PostgreSQL connection string. Add `connection_limit=` to tune the Prisma pool. **With the embedded DB, include `pgbouncer=true` and `connection_limit=1`** (it shares one session across connections, so named prepared statements would collide, and its socket server can interleave the protocol messages of concurrent connections; it runs one query at a time anyway). |
| `EMBEDDED_DB` | `1` | scripts | `1` = `pnpm dev`/`bootstrap`/`start` launch the embedded PGlite server. Set `0` with a real Postgres. |
| `REALTIME_SECRET` | *(generated)* | web, realtime | HMAC secret for room tokens. ≥ 32 random bytes. Must match across web and realtime. |
| `REALTIME_PORT` | `4001` | realtime | Port of the Socket.IO service. |
| `NEXT_PUBLIC_REALTIME_URL` | `http://localhost:4001` | web (browser) | Public URL browsers use for Rooms. Also added to the CSP `connect-src`. Build-time for the client bundle. |
| `REALTIME_API_URL` | `APP_URL` | realtime | Internal URL the realtime service uses to look up tracks (e.g. `http://web:3000` in Docker). |
| `STORAGE_DRIVER` | `local` | web, seed | `local` or `s3`. |
| `STORAGE_DIR` | `./storage` | web, seed | Root for the local driver (relative to the repo root). |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | — | web | S3-compatible storage (AWS S3, Cloudflare R2 `region=auto`, MinIO, B2). |
| `MAX_UPLOAD_MB` | `100` | web | Maximum audio upload size. |
| `ALLOW_REGISTRATION` | `1` | web | `0` closes self-service sign-up. |
| `RATE_LIMIT_SCALE` | `1` in production, `10` in dev | web | Multiplies every rate limit (raise for CI/E2E). |
| `PAYMENTS_PROVIDER` | `demo` | web | `demo` activates plans instantly without charging (development and demo instances). Any other value (production uses `none`) shows paid plans as "coming soon": only switching to Free is allowed until a provider integration is written. |
| `YOUTUBE_SEARCHES_PER_DAY` | `80` | web | Daily budget of new (uncached) YouTube searches. YouTube allows about 100 searches a day per project, in their own quota bucket that resets at midnight Pacific time; the count follows that day and survives restarts (`CACHE_DIR`). Search results are kept 24 h and genre pages 2 days, shared by everyone; charts and artist pages use the regular quota and don't count. |
| `LYRICS_PROVIDER` | `lrclib` | web | Lyrics for songs without artist-provided lyrics. `lrclib` looks them up in the open [LRCLIB](https://lrclib.net) database from the server (titles and artists are sent, listener IPs are not; results are cached for 24 h); `none` turns lookups off. Local files are only looked up when the listener opts in. |
| `YOUTUBE_API_KEY` | — | web | YouTube Data API v3 key: makes YouTube Music the main source (country charts, genre pages, search, artist pages, radio). Without it the world catalog falls back to Audius. Pasting links works either way. Server-side only. |
| `AUDIUS` | `optional` | web | Audius (independent artists) next to YouTube Music: `optional` = off unless a listener switches it on in Settings → Music sources; `on` = on unless they switch it off; `off` = not offered. Without a YouTube key Audius is always on (it's then the only world-catalog source). |
| `SOUNDCLOUD_CLIENT_ID`, `SOUNDCLOUD_CLIENT_SECRET` | — | web | SoundCloud's official API: search, underground scenes, creator pages, related tracks and "Connect SoundCloud" for listeners. Register an app at soundcloud.com/you/apps (SoundCloud requires an Artist Pro subscription to register). The secret is server-side only and also keys the encryption of stored listener tokens. Without them SoundCloud links still play in SoundCloud's official player and search offers SoundCloud's own search page. See PROVIDERS.md. |
| `SOUNDCLOUD_REDIRECT_URI` | `${APP_URL}/api/v1/soundcloud/callback` | web | Must match the redirect URI registered for the SoundCloud app exactly. |
| `SOUNDCLOUD_API_URL`, `SOUNDCLOUD_AUTH_URL` | SoundCloud's hosts | web (tests) | Only for tests against the local stand-in (`e2e/support/soundcloud-mock.mjs`); ignored in production builds. |
| `CACHE_DIR` | system temp dir | web | Where answers YouTube limits per day (searches, genre pages), the daily search count and the assistant's daily message counts are kept across restarts. On Fly.io it's on the volume (`/data/cache`). Safe to delete. |
| `ANTHROPIC_API_KEY` | — | web | Turns on the optional music assistant (Claude, via the Anthropic API). Without it the assistant doesn't appear anywhere. Server-side only; every message costs the server's owner API usage, capped by the two limits below. |
| `AI_ASSISTANT` | — | web | `off` hides the assistant even when `ANTHROPIC_API_KEY` is set. |
| `AI_MODEL` | `claude-opus-5-5` | web | Claude model for the assistant. A smaller model (e.g. `claude-sonnet-5-5`, `claude-haiku-5-5`) answers faster and costs less. |
| `AI_EFFORT` | `medium` | web | How much the model thinks before answering: `low`, `medium`, `high`, `xhigh`, `max`. |
| `AI_MESSAGES_PER_USER_PER_DAY` | `20` | web | Assistant messages each listener can send per day. |
| `AI_MESSAGES_PER_DAY` | `300` | web | Assistant messages for the whole server per day (protects the owner's API bill on open instances). |
| `ADMIN_EMAIL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` | — | prod:init, prod:remove-demo | First administrator of a production instance (created only when none exists), or the new sign-in details for the kept administrator in `prod:remove-demo`. Password ≥ 12 characters. |
| `SEED_DEMO_CONTENT` | — | fly-start | `1` seeds the demo catalog and demo accounts on an empty database (demo deployments only). |
| `SEED_ADMIN_PASSWORD` | dev: `openfy-admin-2026` | seed | **Required** when seeding with `NODE_ENV=production`. |
| `SEED_DEMO_PASSWORD` | `openfy-demo-2026` | seed | Password for demo accounts. |
| `PLUGINS_DIR`, `THEMES_DIR` | `/plugins`, `/themes` | web | Alternative locations for plugins/themes. |
| `PRISMA_LOG` | — | web | `1` logs every SQL query. |
| `OPENFY_NO_FFMPEG` | — | seed | `1` forces WAV output for the demo catalog. |

Secrets (`REALTIME_SECRET`, `S3_*`, `YOUTUBE_API_KEY`, `ANTHROPIC_API_KEY`, `SOUNDCLOUD_CLIENT_SECRET`, database credentials) are only read on the server and never shipped to the browser — only `NEXT_PUBLIC_*` variables reach client code.
