# Architecture

```
          Browser (Next.js client)                               Server
 ┌──────────────────────────────────────┐        ┌──────────────────────────────────┐
 │ Pages (App Router)   zustand stores  │  HTTP  │ apps/web  /api/v1 route handlers │
 │ AudioEngine ─ Web Audio graph        │◄──────►│  route() wrapper: auth, RBAC,    │
 │ PluginHost ─ sandboxed iframes       │        │  CSRF/Origin, scopes, rate limit │
 │ IndexedDB  ─ local files library     │        │  services/ (recs, stats, …)      │
 └──────────────┬───────────────────────┘        │  storage (local FS | S3)         │
                │ WebSocket (signed token)       └───────────────┬──────────────────┘
                ▼                                                │ Prisma
 ┌──────────────────────────────────────┐        ┌───────────────▼──────────────────┐
 │ apps/realtime  Socket.IO Rooms        │──HTTP─►│ PostgreSQL (embedded PGlite in    │
 │ server-clocked room state machine    │ catalog│ dev, real Postgres in production) │
 └──────────────────────────────────────┘        └──────────────────────────────────┘
```

## Decisions

- **Next.js route handlers as the initial backend** (instead of a separate NestJS service). The spec allows this, it halves the moving parts, and the API is still a clean, versioned, public REST surface (`/api/v1`). Business logic lives in `apps/web/src/server/services` and the pure algorithms in `packages/shared`, so extracting an `apps/api` service later is mechanical.
- **Realtime is a separate process** because route handlers can't hold WebSockets. It needs no database: the web API issues short-lived HMAC-signed room tokens (`packages/shared/src/node/room-token.ts`), and track metadata is fetched from the public catalog API rather than trusted from clients.
- **PostgreSQL via Prisma** everywhere. For zero-setup development, `packages/database/scripts/dev-db.ts` runs PGlite (Postgres compiled to WASM) behind the Postgres wire protocol, so the same Prisma client and migrations work unchanged.
- **Algorithms are pure functions** (`packages/shared/src/algorithms`), unit-tested, with no I/O. The server feeds them a cached feature table of the catalog (`services/features.ts`, 60 s TTL).
- **Audio engine** (`packages/audio-engine`): two `<audio>` decks → per-deck gain → 10 biquad filters → optional compressor ("normalize") → master gain → analyser → destination. Crossfades ramp deck gains; the store triggers them on the engine's `nearEnd` event. Without Web Audio it falls back to element volume.
- **Local files never leave the device**: blobs live in IndexedDB; playback uses object URLs; local listens go to a local history store, not the server.

## Security model

| Concern | Implementation |
|---|---|
| Passwords | scrypt (N=16384, r=8, p=1, 64-byte key, random salt), constant-time compare, dummy hash for unknown users |
| Sessions | 32-byte random tokens; only SHA-256 stored; httpOnly + SameSite=Lax + Secure (prod) cookie; 30-day expiry; password change revokes other sessions |
| CSRF | Every cookie-authenticated mutation (including login/register) must carry a same-origin `Origin` / `Sec-Fetch-Site` |
| Authorization | `route({ permission })` checks the RBAC matrix (`packages/shared/src/rbac.ts`) server-side on every request; the UI only hides what you can't use |
| API tokens | Hashed at rest, scoped (`read`, `library:write`, `playlists:write`, `playback:write`), expiring; can never reach admin or account-security endpoints |
| Input validation | zod schemas for every body; Prisma parameterizes all SQL (the only raw SQL uses tagged templates) |
| Uploads | Size limit, magic-byte sniffing (never trust extension/MIME), metadata parsing to reject corrupt files, random storage keys, drafts until reviewed, explicit rights confirmation |
| XSS | React escaping, strict CSP headers, SVG art is generated server-side with escaped labels and served with its own `default-src 'none'` CSP; uploaded SVGs are refused |
| World catalog (Audius) | The server calls only `api.audius.co` (fixed host, ids validated, no redirects followed except the `/resolve` Location, which must be `/v1/tracks/<id>`). Gated/paid, private, deleted and unlisted tracks are filtered out. The browser streams audio from Audius content nodes, whose hostnames vary, so CSP `img-src` and `media-src` allow `https:` (neither can run code); `script-src`, `frame-src` and `connect-src` stay restricted |
| External embeds | CSP allows scripts/frames only from `www.youtube.com`, `s.ytimg.com`, `www.youtube-nocookie.com` and `w.soundcloud.com`, images from `i.ytimg.com`/`*.sndcdn.com`; the server fetches metadata only from fixed oEmbed hosts (no user-controlled URLs → no SSRF; SoundCloud short links follow exactly one redirect, validated) |
| Plugins | Opaque-origin sandboxed iframes + `default-src 'none'` CSP; postMessage RPC gated by user-granted permissions; storage quota |
| Rate limiting | Fixed-window limiter per user/IP on auth, uploads, search, social actions (in-memory; see limitations) |
| Privacy | Private session mode, public/private profiles, activity sharing toggle, full data export, account deletion |

## Data model
See `packages/database/prisma/schema.prisma`. Key entities: `User`, `Session`, `ApiToken`, `Artist`, `Album`, `Track` (with license fields, BPM, Camelot key, audio features), `Genre`, `Mood`, `Playlist`/`PlaylistTrack` (fractional positions for O(1) reorder; `smartRules` JSON for smart playlists), `PlayEvent`, likes/saves/follows, `Room`, `Battle`/`BattleVote`, `Notification`, `Report`, `Upload`, `AuditLog`, `ErrorLog`, `Subscription`.
