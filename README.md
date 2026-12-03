<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.png">
    <img src="docs/assets/logo-light.png" alt="OpenFy" width="360">
  </picture>
</p>

<p align="center"><strong>Music belongs to everyone.</strong><br>A free, open-source, self-hostable music streaming platform.</p>

<p align="center">
  <a href="https://openfy.fly.dev"><b>Open OpenFy</b></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/SELF_HOSTING.md">Self-hosting</a> ·
  <a href="docs/API.md">API</a> ·
  <a href="docs/ROADMAP.md">Roadmap</a>
</p>

<p align="center">
  <a href="https://github.com/VIcStyless/OpenFy/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/VIcStyless/OpenFy/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/VIcStyless/OpenFy/releases/tag/v1.5.0"><img alt="Version 1.5.0" src="https://img.shields.io/badge/version-1.5.0-A973FC"></a>
  <a href="LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-A78BFA"></a>
  <img alt="Next.js 15" src="https://img.shields.io/badge/Next.js-15-12121A">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-Prisma-336791">
</p>

<p align="center">
  <img src="docs/assets/screenshots/home.png" alt="OpenFy home screen" width="900">
</p>

OpenFy is an independent alternative to the big proprietary streaming services, built to run on your own server. It streams openly licensed music and music uploaded by rights holders, plays your own files privately in the browser, lets you browse millions of songs in a **world catalog** built on the Audius open music network and YouTube's music charts, plays YouTube and SoundCloud tracks in the same queue through their official players, and adds discovery and social features that all run on your instance — no third-party analytics, no lock-in.

> 🎧 **Listen now:** [openfy.fly.dev](https://openfy.fly.dev) is the official OpenFy 1.0 instance. Create a free account for playlists, stats, followed artists and listening rooms. The server sleeps when idle, so the first visit can take a few seconds.

## Contents
- [Screenshots](#screenshots)
- [Features](#features)
- [World catalog](#world-catalog)
- [YouTube & SoundCloud](#youtube--soundcloud)
- [Quick start](#quick-start)
- [Architecture](#architecture)
- [Scripts](#scripts)
- [Deploying](#deploying)
- [Principles](#principles)
- [Status](#status)
- [Contributing](#contributing) · [License](#license)

## Screenshots

| Now playing + visualizer | Listening statistics |
|---|---|
| <img src="docs/assets/screenshots/now-playing.png" alt="Now playing with the radial visualizer"> | <img src="docs/assets/screenshots/stats.png" alt="Statistics page"> |
| **Wrapped** | **Mobile** |
| <img src="docs/assets/screenshots/wrapped.png" alt="OpenFy Wrapped story"> | <img src="docs/assets/screenshots/mobile.png" alt="Mobile now playing" width="260"> |

## Features

### Listening
- **A real audio engine** — Web Audio with dual-deck **crossfade**, **gapless playback** (the next song is preloaded), **10-band EQ** with presets and your own saved profiles, bass boost, stereo balance, mono, loudness normalization and playback speed.
- **Full player** — shuffle, repeat, an editable drag-and-drop queue, keyboard shortcuts, OS media keys (Media Session), mini, expanded and full-screen modes, and playback that keeps going while you browse.
- **Synced lyrics for every song** — YouTube Music, Audius, OpenFy uploads and local files: the current line follows the music, tap a line to jump there, nudge the timing per song. From the artist, the file's own tags, or the open [LRCLIB](https://lrclib.net) database (looked up by the server; local files only if you opt in).
- **AI lyrics transcription** — no lyrics anywhere? For local files and OpenFy uploads, a speech-recognition model (Whisper) transcribes the song **on your device**, as timed lyrics: the audio never leaves it, the model downloads once from Hugging Face, and the result stays in your browser. Not available for YouTube songs, whose audio YouTube doesn't give to apps.
- **OpenFy Visualizer** — audio-reactive radial, bars, spectrum, waveform and particle modes, and a Now Playing background that breathes with the bass.
- **Local files** — import MP3, WAV, FLAC, OGG, AAC or M4A (files, folders, drag and drop) with tags, embedded art and duplicate detection; browse by album, artist or recently added, see each file's details (format, bitrate, sample rate, tags), add your own `.lrc` lyrics, and see the song's real waveform in Now Playing. Files are **stored only in your browser** and are never uploaded.
- **World catalog** — the songs everyone listens to on YouTube Music: charts from your country and others, genre pages, search and artist pages, plus — if you switch it on — millions of tracks from independent artists on Audius ([details below](#world-catalog)).
- **Sleep timer** — fades out and pauses after 15–90 minutes or at the end of the current track.
- **Installable app** — install OpenFy on desktop or phone; it opens offline (local files keep playing).
- **YouTube & SoundCloud** — paste a link and it plays in the provider's official player ([details below](#youtube--soundcloud)). With API credentials, search SoundCloud, browse creators and underground scenes, and connect your SoundCloud account; SoundCloud songs play in a queue of their own, as SoundCloud's terms require ([docs/PROVIDERS.md](docs/PROVIDERS.md)).
- **Custom display** — change how a song looks for you (title, artist, cover) on your device; an "edited" mark always shows the original and its source.
- **Favourite and add to playlist from the player**, related music and radio for every source on Now Playing.
- **Command palette** — Ctrl/⌘ K to go anywhere, play your playlists, search and control the player from the keyboard; swipe gestures for the player on phones.

### Discovery
- **Universal search** — one search across OpenFy, YouTube Music, Audius, your local files and SoundCloud, with tabs (All, Songs, Artists, Albums, Playlists, Local files, SoundCloud, People), source and length filters, sorting, suggestions and recent searches and artists kept on your device.
- **Discover** — underground scenes (phonk, Brazilian funk, hardtekk, techno, house, trap, remixes, DJ sets…) from YouTube Music, Audius and SoundCloud, rising artists, and a home page with Continue listening, Recently played across sources, genre doors and your recent activity.
- **AI DJ** — themed listening sessions (focus, workout, late night…) and genres to try next, from OpenFy's own engine — no external AI service; every session says how its songs were chosen.
- **Music assistant (optional)** — ask in your own words: "put on something for the gym", "make me a playlist of new reggaeton", "what is this song about?", "set a sleep timer". It finds and plays music, makes playlists, controls the player and answers questions about songs and the app. Built on Claude (Anthropic API); it appears only when the server has an `ANTHROPIC_API_KEY`, with daily limits per listener and per server. OpenFy doesn't keep the chat, and local files stay private.
- **Pick your genres** — new listeners choose a few genres and scenes, so their mix starts from real popular songs in them before OpenFy learns from what they play.
- **Your Daily Mix** — personal picks from YouTube Music (and Audius, if you use it) based on what you play, each with the reason it was chosen; at most two songs per artist, plenty of artists you haven't heard, plus "Discover something new" and "Because you listen to…" shelves.
- **OpenFy DNA** — a taste profile built from everything you play (OpenFy, YouTube Music, Audius) and your likes: archetype, genre and mood DNA, a sound radar, diversity and peak hours.
- **Discover, Radio and Vibe** — recommendations re-ranked for diversity; endless stations from any track, artist, genre, mood or your DNA; describe a vibe (English or Spanish) and get a playlist from the whole world catalog.
- **OpenFy Mix** — reorders a playlist for smooth transitions using the Camelot wheel, BPM (including half and double time) and an energy curve.
- **Smart playlists** — rules (genre, mood, BPM, energy, key, year, liked…) that keep the playlist up to date.
- **Playlist tools** — custom covers, pinned playlists, find and sort, "songs that fit this playlist", folders, version history with restore, export (M3U, XSPF, CSV, OpenFy JSON) and import (OpenFy JSON, M3U, CSV or a plain list of songs, matched with OpenFy, YouTube Music and, if you use it, Audius).
- **Smart shuffle** — random, without the same artist twice in a row.

### Social
- **Rooms** — synchronized listening with a server clock, drift correction, a voting queue, chat, emoji reactions, host controls (hand over the room, remove listeners, delete messages) and invitations by link, code or QR code.
- **Battles** — two tracks, one vote.
- **Profiles and feed** — follows, friend activity, public profiles and collaborative playlists.
- **Stats & Wrapped** — daily minutes, time of day, weekdays, top tracks, artists, genres and moods, streaks, a month-by-month timeline with the artists you discovered, plus a story-style weekly, monthly or yearly Wrapped and a recap card to share.

### For operators
- **Admin & Studio** — users and roles, catalog editing, uploads with license capture and file-type checks, a review queue, reports and moderation, error and audit logs, storage stats and health.
- **Plugins** — run sandboxed with explicit permissions; three examples ship in `plugins/`.
- **Themes** — JSON token files, dark and light (Midnight, Aurora, Ember, Sakura Night, Daylight, Paper); listeners can set an accent color, interface size and import/export their own themes ([docs/THEMES.md](docs/THEMES.md)).
- **Public REST API** — at `/api/v1`, with scoped personal access tokens.
- **Quality** — ESLint and accessibility checks (axe-core, WCAG 2.1 AA) in the test suite; browser errors are reported to the admin error log.
- **Security** — scrypt password hashes, hashed session tokens, CSRF Origin checks, server-side RBAC on every endpoint, rate limits and a strict CSP.

## World catalog

Open **World catalog** in the sidebar for a large music database you can browse like YouTube Music:
- **Top songs** — the most popular songs on YouTube Music in your country, and the charts of other countries (USA, UK, Mexico, Brazil, Korea…).
- **Genres** — Pop, Latin, Reggaeton, Hip-Hop, R&B, Rock, Electronic, K-Pop & Asia and more: the most-viewed music of the last few months on YouTube Music.
- **Search** — YouTube Music songs; with Audius on, also independent artists, playlists and albums from Audius. The main search page shows them too.
- **Artist pages** — for YouTube Music artists (and Audius artists): popular and latest songs, albums, playlists and bio.
- **Rooms and Battles** — queue any song in a listening room, or pit two songs against each other.
- **Playlists and albums** — play, shuffle or queue them.
- **Save** any track to your library, or **add it to your playlists** next to OpenFy tracks.
- **Follow artists** and get their new tracks on your home page.
- **World radio** — an endless station from any song, artist or genre: more from the artist, the genre's popular songs and your country's chart. It also keeps the music going when your queue ends.
- Your world-catalog listens count in **Stats and Wrapped**.

Where the music comes from (**Settings → Music sources**):
- **YouTube Music** is the main source; **Audius** is optional — off by default, one switch away (the server can change the default with `AUDIUS`). Without a YouTube key, Audius is the world catalog.
- **[Audius](https://audius.co)** — an open music network where artists upload their own music. Its [public API](https://docs.audius.org) lets apps stream it, with no key needed.
  - Tracks stream from Audius straight to your browser, so the equalizer, crossfade and visualizer all work.
  - Paid and gated tracks are left out.
  - Rights questions about a track go to Audius.
- **YouTube Music** — the main source when the server has a `YOUTUBE_API_KEY`. OpenFy uses the official YouTube Data API for charts, genres, search and artist pages, and shows each video as a song: clean title, artist and square artwork.
  - Songs play through YouTube's official player, controlled from OpenFy's player bar (YouTube's controls and captions are off). YouTube requires its player to stay visible — at least 200 × 200 pixels, with nothing on top — so OpenFy shows the video like square cover art: in the cover's place on Now Playing, at the bottom of the sidebar on large screens and beside the lyrics above the player bar on phones. It never covers the page, and OpenFy doesn't hide it, crop it, extract its audio or route it through a proxy: all of that is against YouTube's terms. YouTube itself may still show its logo or the title for a moment when a video starts or pauses.
  - YouTube doesn't let apps play its audio any other way, so the equalizer, crossfade, visualizer and lyrics transcription don't apply to these songs.
  - YouTube allows about 100 searches a day per project, so new searches are budgeted (`YOUTUBE_SEARCHES_PER_DAY`, default 80) and shared: results are kept 24 hours and genre pages 2 days, across restarts. Charts and artist pages are cheap and always available.

There is no official YouTube Music API, and OpenFy doesn't scrape services: everything comes from the public YouTube Data API.

## YouTube & SoundCloud

Open **YouTube & SoundCloud** in the sidebar and paste a link to a single track:

```
https://www.youtube.com/watch?v=…      https://music.youtube.com/watch?v=…
https://youtu.be/…                     https://soundcloud.com/<artist>/<track>
https://on.soundcloud.com/…
```

Single-track Audius links (`https://audius.co/<artist>/<track>`) work too. YouTube and Audius tracks join your queue next to catalog tracks and local files; **SoundCloud tracks play in a queue of their own** (SoundCloud's API terms rule out playing its content together with other services'). The play, pause, seek, next and volume controls all work. Save the tracks you like to your library. If the server has a `YOUTUBE_API_KEY`, signed-in users can also search YouTube from that page.

**SoundCloud search** — with `SOUNDCLOUD_CLIENT_ID` and `SOUNDCLOUD_CLIENT_SECRET` (SoundCloud requires an Artist Pro subscription to register an API app), OpenFy searches tracks, creators and playlists through SoundCloud's official API, shows underground scenes and related tracks, and lets listeners connect their SoundCloud account (OAuth 2.1 + PKCE) to see their likes and playlists. Every SoundCloud song credits its uploader, links to its SoundCloud page and shows the official "Powered by SoundCloud" logo; caching is session-only. Without credentials, search links to SoundCloud's own search. Details: [docs/PROVIDERS.md](docs/PROVIDERS.md).

How it stays legitimate:
- Playback happens in **YouTube's and SoundCloud's official embedded players**, shown in a small card while they play.
- OpenFy never downloads, records or proxies their audio, and doesn't strip their ads.
- The server only fetches public **oEmbed metadata** (title, artist, thumbnail).
- Videos whose owners disabled embedding are refused.

Limits that follow from this, because the audio stays inside the provider's player:
- OpenFy's EQ, crossfade, speed control and visualizer don't apply to these tracks.
- Their plays don't count toward your stats.
- SoundCloud songs can't be added to OpenFy playlists (playlists play as one session with other sources).

## Quick start

Requirements: **Node.js ≥ 20.11** and **pnpm 9**. `ffmpeg` is optional: with it, the demo catalog is rendered as MP3 instead of WAV.

```bash
git clone https://github.com/VIcStyless/OpenFy.git && cd OpenFy
pnpm install
pnpm bootstrap   # creates .env with random secrets, migrates, renders the demo catalog, seeds demo data
pnpm dev         # embedded Postgres + realtime + web → http://localhost:3000
```

There's nothing else to install: `pnpm dev` runs an **embedded PostgreSQL** (PGlite over the Postgres wire protocol) and applies pending migrations on start.

For local development the seed adds a demo catalog and these accounts. They don't exist on the official instance:

| Role | Login | Password |
|---|---|---|
| Listener | `demo@openfy.local` | `openfy-demo-2026` |
| Admin | `admin@openfy.local` | `openfy-admin-2026` |
| Artist | `mirela@openfy.local` | `openfy-demo-2026` |

<details>
<summary><b>About the demo music (development only)</b></summary>

All 33 demo tracks by 9 **fictional** artists are composed on your machine by a small deterministic synthesizer (`packages/database/scripts/synth.ts`): drums, bass, chords, melodies and effects, arranged per genre. They are dedicated to the public domain (CC0).

- Their BPM and key are real, because they're the generation parameters. That's what lets OpenFy Mix do genuine harmonic mixing.
- Energy, valence and danceability are estimates derived from the generation style.
- Cover art is generated SVG.

To add real music, use **Admin → Upload**: you confirm you hold the rights and choose a license.
</details>

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>Next.js UI · Web Audio engine<br/>IndexedDB local files] -->|REST /api/v1| W[Web app<br/>Next.js route handlers]
  B <-->|Socket.IO| R[Realtime<br/>Rooms service]
  B -.->|official embeds| E[YouTube / SoundCloud players]
  B -.->|audio streams| AU[Audius network]
  W -.->|catalog API| AU
  W --> D[(PostgreSQL<br/>Prisma)]
  W --> S[(Storage<br/>local disk or S3/R2)]
  R -->|track lookups| W
  W -.->|oEmbed metadata| O[youtube.com / soundcloud.com]
```

```
apps/web            Next.js 15 app: UI, REST API (/api/v1), server modules (src/server)
apps/realtime       Socket.IO service for Rooms
packages/shared     Types, zod schemas, RBAC, generative art, recommendation algorithms, link parsing
packages/audio-engine  Web Audio engine (decks, crossfade, EQ, compressor, analyser)
packages/database   Prisma schema & migrations, embedded dev DB, demo synthesizer, seed
packages/plugins    Plugin SDK + sandboxed host with permission checks
plugins/ themes/    Example plugins and theme files
docs/ infrastructure/  Documentation, Dockerfiles, Fly.io config
```

More: [Architecture](docs/ARCHITECTURE.md) · [Public API](docs/API.md) · [Plugins](docs/PLUGINS.md) · [Themes](docs/THEMES.md) · [Environment variables](docs/ENVIRONMENT.md)

## Scripts

| Command | What it does |
|---|---|
| `pnpm bootstrap` | First-time setup (safe to re-run; never overwrites `.env` or a seeded database) |
| `pnpm dev` | Full stack in development mode (applies pending migrations first) |
| `pnpm build` / `pnpm start` | Production build / run it |
| `pnpm test` | Unit tests (Vitest): algorithms, RBAC, link parsing, plugin sandbox, room engine |
| `pnpm test:e2e` | Playwright end-to-end tests against a running stack (`E2E_SKIP_EXTERNAL=1` skips the Audius, YouTube and SoundCloud tests offline) |
| `pnpm typecheck` | TypeScript across the monorepo |
| `pnpm db:seed -- --reset` | **Wipe** and reseed the development database |
| `pnpm audio:generate -- --force` | Re-render the demo catalog audio |

## Deploying
- **Fly.io** — a single machine running web, realtime and the embedded database. This is how [openfy.fly.dev](https://openfy.fly.dev) runs.
- **Docker Compose** — PostgreSQL, web and realtime.
- **Bare metal** — Node and PostgreSQL directly.

All three, plus backups, scaling and a hardening checklist, are in **[docs/SELF_HOSTING.md](docs/SELF_HOSTING.md)**.

## Principles
- **No scraping and no DRM circumvention.** OpenFy never scrapes other services and never assumes commercial streaming rights. Every catalog track carries explicit license metadata.
- **Your files stay yours.** Local files never leave your device unless you explicitly upload them.
- **Plugins are sandboxed.** They get only the permissions they declare.
- **Honest software.** No dark patterns, no fake buttons. [docs/ROADMAP.md](docs/ROADMAP.md) says plainly what isn't built yet.

## Status
OpenFy is young and moving fast. Version 1.0.0 was the first official release; see the [CHANGELOG](CHANGELOG.md) for what's new. These are not implemented yet: payments (every feature is free, paid plans show as "coming soon"), a desktop app (OpenFy installs as a web app instead), multi-instance realtime (Redis), email verification, automatic BPM and key analysis for uploads, and offline playback of streamed music. The Docker Compose and S3 setups haven't been tested end to end. The full list is in [docs/ROADMAP.md](docs/ROADMAP.md).

## Contributing
Issues and pull requests are welcome; start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Please report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## License
OpenFy is free software under the **GNU Affero General Public License v3.0** ([LICENSE](LICENSE)). If you run a modified OpenFy as a network service, the AGPL requires you to offer your users its source code.
