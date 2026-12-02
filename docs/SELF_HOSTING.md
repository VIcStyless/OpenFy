# Self-hosting & deployment

## Option A — Docker Compose (Postgres + web + realtime)
```bash
cp .env.example .env
# edit: APP_URL, NEXT_PUBLIC_REALTIME_URL, REALTIME_SECRET (openssl rand -hex 32), SEED_ADMIN_PASSWORD, POSTGRES_PASSWORD
docker compose -f infrastructure/docker-compose.yml up -d --build
docker compose -f infrastructure/docker-compose.yml run --rm web pnpm --filter @openfy/database migrate:deploy
docker compose -f infrastructure/docker-compose.yml run --rm web pnpm db:seed      # optional demo catalog
```
The compose file runs PostgreSQL 16, the web app on `:3000` and realtime on `:4001`, with named volumes for the database and media. Put a TLS reverse proxy (Caddy, nginx, Traefik) in front and proxy WebSocket upgrades for the realtime host.

> The Docker files are provided and reviewed but were **not executed** in the environment where this release was built (no Docker available). Please report issues.

## Option A2 — Fly.io (single machine, how openfy.fly.dev runs)
`fly.toml` + `infrastructure/fly/Dockerfile` run web + realtime + the embedded Postgres on one machine with a 1 GB volume at `/data` (database in `/data/pglite`, media in `/data/storage`). On every boot `scripts/fly-start.mjs` applies migrations and runs `prod:init`: it creates the genre/mood taxonomy and, if the database has no administrator, one from the `ADMIN_EMAIL`, `ADMIN_USERNAME` and `ADMIN_PASSWORD` secrets. No demo content is created. For a demo instance instead, build with `--build-arg DEMO_CONTENT=1` and set `SEED_DEMO_CONTENT=1` (plus `SEED_ADMIN_PASSWORD`/`SEED_DEMO_PASSWORD`).
```bash
fly apps create <name>
fly volumes create openfy_data --app <name> --region cdg --size 1
fly ips allocate-v4 --shared --app <name> && fly ips allocate-v6 --app <name>
fly secrets set --app <name> REALTIME_SECRET=$(openssl rand -hex 32) ADMIN_EMAIL=… ADMIN_USERNAME=… ADMIN_PASSWORD=…
fly deploy --remote-only
```
Update `app`, `APP_URL` and both `NEXT_PUBLIC_REALTIME_URL` entries in `fly.toml` for your app name. Fly's free shared IPv4 only serves ports 80/443, so `scripts/edge-proxy.mjs` exposes everything on one port: `/socket.io/*` (including WebSocket upgrades) goes to the realtime service and everything else to Next.js — Rooms work over plain HTTPS on the same domain. The `DATABASE_URL` for the embedded database must include `pgbouncer=true` and `connection_limit=1`. To turn an instance that was seeded with demo content into a production one, back up first, then run `pnpm --filter @openfy/database prod:remove-demo` (a dry run that lists what would be deleted) and again with `-- --confirm`. It deletes the synthetic demo catalog and the seeded `*@openfy.local` accounts, keeps the administrator, and with `ADMIN_*` set replaces the administrator's email, username and password. On the embedded database, run these cleanups at boot instead (PGlite allows one connection): set the secret `OPENFY_REMOVE_DEMO=dry-run` or `=confirm` (confirm copies the database directory to `/data/backup-pglite-<time>` first), then unset it. `OPENFY_REMOVE_TEST_DATA` works the same way for what browser tests run against a live instance leave behind (`e2e_<id>@example.com` accounts and "World battle <id>" battles; `prod:remove-test-data`). The machine auto-stops when idle (first request after idle takes a few seconds). The embedded database is single-machine only — for real traffic, use a managed Postgres (`EMBEDDED_DB=0`, `DATABASE_URL` as a secret). Back up with `fly ssh console` + `pg_dump` against `127.0.0.1:54329`, or snapshot the volume (`fly volumes snapshots`).

## Option B — bare metal / VM
1. Node.js ≥ 20.11, pnpm 9, PostgreSQL ≥ 14, optional ffmpeg.
2. `pnpm install --frozen-lockfile`
3. Create `.env` (see [ENVIRONMENT.md](ENVIRONMENT.md)); set `EMBEDDED_DB=0`, `DATABASE_URL=postgresql://…`.
4. `pnpm db:generate && pnpm db:migrate`
5. `ADMIN_EMAIL=… ADMIN_USERNAME=… ADMIN_PASSWORD=… pnpm --filter @openfy/database prod:init` (taxonomy + first administrator), or for a demo instance `SEED_ADMIN_PASSWORD=… pnpm db:seed`
6. `pnpm build`, then run two services (systemd, pm2…):
   - `pnpm --filter @openfy/web start` (port 3000)
   - `pnpm --filter @openfy/realtime start` (port `REALTIME_PORT`)

## Storage
- **Local** (`STORAGE_DRIVER=local`): files under `STORAGE_DIR`. Back it up together with the database.
- **S3-compatible** (`STORAGE_DRIVER=s3`): Cloudflare R2 (`S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com`, `S3_REGION=auto`), MinIO, AWS S3. Audio is proxied through `/api/v1/tracks/:id/stream` so access control (drafts, takedowns) is always enforced.

## Backups
- Database: `pg_dump -Fc "$DATABASE_URL" > openfy-$(date +%F).dump` (restore with `pg_restore`). Schedule daily and keep off-site copies.
- Media: sync `STORAGE_DIR` (e.g. `restic`, `rclone`) or enable bucket versioning.
- The embedded dev DB lives in `.data/pglite` — development only, don't use it in production.

## Scaling notes
- Run several web instances behind a load balancer; they are stateless apart from the **in-memory rate limiter** (enforce limits at the proxy too) and the 60 s catalog feature cache.
- The realtime service keeps room state in memory: run **one** instance (or add the Socket.IO Redis adapter + shared state — not implemented yet).
- Put a CDN in front of `/api/v1/art/*` (immutable) and cover images (`/api/v1/media/covers/*`).

## Hardening checklist
- HTTPS only; set `APP_URL` to the https origin (enables `Secure` cookies via `NODE_ENV=production`).
- Strong unique `REALTIME_SECRET`; change or delete seeded demo accounts.
- `ALLOW_REGISTRATION=0` for private instances.
- Restrict Postgres to the private network; least-privilege DB user.
- Monitor `/api/v1/health` and the admin **Logs** tab.
