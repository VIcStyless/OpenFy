# Environment variables

All services read the single **repository-root `.env`**. `pnpm bootstrap` creates it from `.env.example` with a random `REALTIME_SECRET` and never overwrites an existing file. Never commit `.env`.

| Variable | Default | Used by | Description |
|---|---|---|---|
| `APP_URL` | `http://localhost:3000` | web, realtime | Public URL of the web app. Used for Origin (CSRF) checks and as the realtime CORS origin. |
| `DATABASE_URL` | embedded dev DB on `127.0.0.1:54329` | web, database | PostgreSQL connection string. Add `connection_limit=` to tune the Prisma pool. **With the embedded DB, include `pgbouncer=true`** (it shares one session across connections; named prepared statements would collide). |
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
| `YOUTUBE_SEARCHES_PER_DAY` | `80` | web | Daily budget of uncached YouTube searches (each costs 100 of the 10,000 free quota units). Cached results, top songs and artist pages don't count. |
| `LYRICS_PROVIDER` | `lrclib` | web | Lyrics for songs without artist-provided lyrics. `lrclib` looks them up in the open [LRCLIB](https://lrclib.net) database from the server (titles and artists are sent, listener IPs are not; results are cached for 24 h); `none` turns lookups off. Local files are only looked up when the listener opts in. |
| `YOUTUBE_API_KEY` | — | web | Optional YouTube Data API v3 key. Enables YouTube search (signed-in users, results cached 30 min) and the YouTube music-videos chart in the world catalog (cached 1 h). Pasting links works without it. Server-side only. |
| `ADMIN_EMAIL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` | — | prod:init, prod:remove-demo | First administrator of a production instance (created only when none exists), or the new sign-in details for the kept administrator in `prod:remove-demo`. Password ≥ 12 characters. |
| `SEED_DEMO_CONTENT` | — | fly-start | `1` seeds the demo catalog and demo accounts on an empty database (demo deployments only). |
| `SEED_ADMIN_PASSWORD` | dev: `openfy-admin-2026` | seed | **Required** when seeding with `NODE_ENV=production`. |
| `SEED_DEMO_PASSWORD` | `openfy-demo-2026` | seed | Password for demo accounts. |
| `PLUGINS_DIR`, `THEMES_DIR` | `/plugins`, `/themes` | web | Alternative locations for plugins/themes. |
| `PRISMA_LOG` | — | web | `1` logs every SQL query. |
| `OPENFY_NO_FFMPEG` | — | seed | `1` forces WAV output for the demo catalog. |

Secrets (`REALTIME_SECRET`, `S3_*`, database credentials) are only read on the server and never shipped to the browser — only `NEXT_PUBLIC_*` variables reach client code.
