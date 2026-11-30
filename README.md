# OpenFy

**Music belongs to everyone.**

🎧 **Live demo: [openfy.fly.dev](https://openfy.fly.dev)** — create a free account to try DNA, playlists and Rooms. (The demo server sleeps when idle; the first visit can take a few seconds.)

OpenFy is a free, open-source, self-hostable music streaming platform — an independent alternative to the big proprietary services. It streams openly-licensed and rights-holder-uploaded music, plays your own local files privately in the browser, and adds social and discovery features that run entirely on your own server.

> OpenFy never scrapes other services, never bypasses DRM, and never assumes commercial streaming rights. Every catalog track carries explicit license metadata.

---

## Highlights

| | |
|---|---|
| 🎧 **Real player** | Web Audio engine with dual-deck **crossfade**, **10-band EQ**, volume normalization, playback speed, shuffle/repeat, editable queue, keyboard shortcuts, Media Session (OS media keys), mini/expanded/full-screen player, persistent playback across navigation |
| 🌈 **OpenFy Visualizer** | Real-time audio-reactive canvas (radial, bars, waveform) driven by an `AnalyserNode` |
| 🧬 **OpenFy DNA** | Taste profile from your listening history and likes: archetype, genre/mood DNA, sound radar, diversity, discovery and peak-hour |
| ✨ **Discover · Radio · Vibe** | Content-based recommendations with diversity re-ranking; endless stations from any track/artist/genre/mood or your DNA; "describe a vibe" (English + Spanish) → playlist |
| 🎚️ **OpenFy Mix** | Re-orders a playlist for smooth transitions using the Camelot wheel, BPM (incl. half/double time) and an energy curve |
| 🪄 **Smart playlists** | Rule-based playlists (genre, mood, BPM, energy, key, year, liked…) that update themselves |
| 👥 **Rooms** | Real-time synchronized listening (Socket.IO): server-clocked playback, drift correction, voting queue, chat, host controls |
| ⚔️ **Battles & Social** | Track battles with voting, follows, friend activity feed, public profiles, collaborative playlists |
| 📊 **Stats & Wrapped** | Listening analytics (daily minutes, time-of-day, weekday, top tracks/artists/genres/moods, streaks) and story-style weekly/monthly/yearly Wrapped |
| 💾 **Local files** | Import MP3/WAV/FLAC/OGG/AAC/M4A (files or folders, drag & drop), ID3/Vorbis tags + embedded art, duplicate detection, local playlists — **stored only in your browser** |
| 🛡️ **Admin & Studio** | Users & roles, catalog CRUD, uploads with license capture and content sniffing, review queue, reports/moderation, error & audit logs, storage stats, system health |
| 🧩 **Plugins & themes** | Sandboxed plugin runtime with explicit permissions; JSON themes |
| 🔌 **Public API** | `/api/v1` REST API with personal access tokens and scopes |

## Quick start (local, zero external services)

Requirements: **Node.js ≥ 20.11** and **pnpm 9**. Optional: `ffmpeg` (makes the demo catalog MP3 instead of WAV).

```bash
pnpm install
pnpm bootstrap   # creates .env (random secrets), migrates the DB, synthesizes the demo catalog, seeds demo data
pnpm dev         # embedded Postgres + realtime server + web app → http://localhost:3000
```

Demo accounts created by the seed (development only):

| Role | Login | Password |
|---|---|---|
| Listener | `demo@openfy.local` | `openfy-demo-2026` |
| Admin | `admin@openfy.local` | `openfy-admin-2026` |
| Artist | `mirela@openfy.local` | `openfy-demo-2026` |

`pnpm dev` starts an **embedded PostgreSQL** (PGlite exposed over the Postgres wire protocol) so you don't need to install anything. For production, point `DATABASE_URL` at a real PostgreSQL server — see [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md).

### About the demo music
All 33 demo tracks by 9 **fictional** artists are composed on your machine by a small deterministic synthesizer (`packages/database/scripts/synth.ts`) — drums, bass, chords, melodies, effects, genre-specific arrangements — and dedicated to the public domain (CC0). Their BPM and key metadata are real (they are the generation parameters), which is what lets OpenFy Mix do genuine harmonic mixing. Energy/valence/danceability are estimates derived from the generation style. Cover art is generated SVG.

To add real music, upload it through **Admin → Upload** (you must confirm you hold the rights and pick a license).

## Scripts

| Command | What it does |
|---|---|
| `pnpm bootstrap` | First-time setup (safe to re-run; never overwrites `.env` or an already-seeded DB) |
| `pnpm dev` | Full stack in development mode |
| `pnpm build` / `pnpm start` | Production build / run it locally |
| `pnpm test` | Unit tests (Vitest): recommendation algorithms, RBAC, plugin sandbox, realtime room engine and tokens |
| `pnpm test:e2e` | Playwright end-to-end tests (needs the stack running; `npx playwright install chromium` once) |
| `pnpm typecheck` | TypeScript across the monorepo |
| `pnpm db:seed -- --reset` | **Wipe** and reseed the development database |
| `pnpm audio:generate -- --force` | Re-render the demo catalog audio |

## Repository layout

```
apps/
  web/            Next.js 15 app: UI + REST API (/api/v1) + server modules (src/server)
  realtime/       Socket.IO service for OpenFy Rooms
packages/
  shared/         Types, zod schemas, RBAC, generative art, and all recommendation algorithms
  audio-engine/   Web Audio engine (decks, crossfade, EQ, compressor, analyser)
  database/       Prisma schema, migrations, embedded dev DB, demo synthesizer, seed
  plugins/        Plugin SDK + sandboxed host with permission checks
plugins/          Example plugins (sleep timer, listening journal, now-playing toasts)
themes/           Theme token files (JSON)
docs/             Architecture, API, plugins, themes, self-hosting, environment, roadmap
infrastructure/   Dockerfiles and docker-compose
```

## Documentation
- [Architecture](docs/ARCHITECTURE.md) · [Public API](docs/API.md) · [Plugins](docs/PLUGINS.md) · [Themes](docs/THEMES.md)
- [Self-hosting & deployment](docs/SELF_HOSTING.md) · [Environment variables](docs/ENVIRONMENT.md) · [Roadmap & status](docs/ROADMAP.md)
- [Contributing](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security policy](SECURITY.md)

## License
OpenFy is free software licensed under the **GNU Affero General Public License v3.0** ([LICENSE](LICENSE)). If you run a modified OpenFy as a network service, the AGPL requires you to offer your users the corresponding source code.
