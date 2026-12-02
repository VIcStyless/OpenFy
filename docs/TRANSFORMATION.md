# OpenFy transformation — audit, plan and progress

Working branch: `next/transformation` (from `main` at v1.1.1), released as **v1.2.0** on 2026-12-02. This document is the checkpoint log:
each workstream is committed only after type checking, unit tests, a production build and the
relevant browser tests pass. Anything not finished is listed under "Not started / next".

## 1. Architecture map (as audited)

| Layer | Where | Notes |
|---|---|---|
| Web app | `apps/web` (Next.js 15 App Router, React 19, Tailwind v4) | Route groups `(app)` (shell: sidebar, top bar, player bar, embed dock) and `(auth)`. Client state in zustand (`lib/player.ts`, `lib/stores.ts`), data with SWR (`lib/api.ts`). |
| API | `apps/web/src/app/api/v1/**` + `server/http.ts` | `route()` wrapper: auth (session cookie or scoped API token), RBAC permission, Origin-based CSRF check, per-route rate limits, zod bodies, JSON errors. Services in `server/services/*`. |
| Database | `packages/database` (Prisma, PostgreSQL; embedded PGlite for dev and the Fly instance) | 4 migrations. Catalog (Artist/Album/Track), social (Follow, Room, Battle, Notification, Report), world catalog cache (WorldTrack, WorldPlay, WorldFollow), external items, uploads, audit/error logs. |
| Audio | `packages/audio-engine` | Two `<audio>` decks → Web Audio graph (10-band EQ → optional compressor → master → analyser). Crossfade between decks, rate, volume curve. Lazily created on first gesture. |
| Player state | `apps/web/src/lib/player.ts` | Queue, shuffle/repeat, radio continuation, persistence (localStorage), Media Session, play reporting (catalog plays, world plays), routing to the engine (catalog/local/Audius) or to the embeds (YouTube/SoundCloud via `lib/embeds.ts`). |
| Embedded players | `lib/embeds.ts`, `components/embed-dock.tsx`, `lib/embed-slot.ts` | Official YouTube/SoundCloud iframes, never moved in the DOM; the dock is positioned over places the layout reserves (Now Playing slot, player column, mobile strip). |
| World catalog | `server/services/world.ts` | Audius API (full streams) + YouTube Data API (charts, search with a daily budget, artist uploads). Results cached in-process; WorldTrack rows store metadata for playlists/plays. |
| Intelligence | `packages/shared/src/algorithms/*`, `server/services/recs.ts` | DNA, Discover, Radio, Mix (Camelot/BPM/energy), Vibe (EN/ES text → features), smart playlists, Wrapped/stats. Pure functions with unit tests. |
| Realtime | `apps/realtime` (Socket.IO) | Listening Rooms: in-memory room state, server clock sync, host/everyone controls, voting queue, chat. Joins with a short-lived HMAC token from the web app. |
| Plugins | `packages/plugins`, `lib/plugins.ts`, `plugins/*` | Sandboxed iframes (`allow-scripts`, CSP `default-src 'none'`), postMessage RPC checked against user-granted permissions. |
| Local library | `lib/local-db.ts` | IndexedDB (files, covers, tracks, playlists, private history), `music-metadata` for tags and artwork. Never uploaded. |
| Deploy | `fly.toml`, `infrastructure/docker`, `scripts/fly-start.mjs` | One Fly machine: embedded Postgres on a volume, migrations + production init at boot, edge proxy for web + realtime on one port. |

## 2. Audit findings (verified in code)

Working and solid: authentication/session handling, CSRF/RBAC/token scopes, rate limiting,
storage key validation (no path traversal), outbound fetch allow-lists (no SSRF), escaped
generated SVG with its own strict CSP, CSP for the app, plugin sandbox, honest "coming soon"
for paid plans (no fake buttons found; no TODO/mock markers in production code).

Gaps that matter for the live product (production runs without the demo catalog, so almost all
listening is YouTube Music and Audius):

1. **Intelligence ignores the world catalog.** DNA, Discover, Vibe, Mix and catalog Radio only
   read OpenFy catalog tracks and catalog plays. On the live instance they are empty.
2. **Lyrics only exist for catalog tracks** that have a `lyrics` text field, and are never
   synced. YouTube/Audius/local songs show "not available".
3. **No light theme and no personalization beyond 4 dark token sets.** ~100 hard-coded
   `white` overlays assume a dark background.
4. **Not installable** (no web app manifest, no service worker).
5. **Player gaps**: no stereo balance/mono/bass control, no saved custom EQ profiles, no
   gapless hand-off, plain random shuffle, 3 visualizer styles, no shortcut reference.
6. **Playlists**: no folders, no export/import, no version history.
7. **Rooms**: no reactions, no host moderation (remove/ban), room state is in memory only.
8. **Search**: no recent searches or suggestions; no type filters.
9. Large libraries render every row (no virtualization) — local libraries of thousands of files.

## 3. Plan (workstreams, in order)

| # | Workstream | Status |
|---|---|---|
| A | Synced lyrics for every source (LRCLIB, server-side, cached, can be disabled); lyrics view with follow-along and tap-to-seek; lyrics on Now Playing | **done** |
| B | World-aware intelligence: DNA, "For you" mixes with explanations and artist diversity, Vibe over the world catalog | **done** |
| C | Personalization: light themes, custom accent, compact density, theme import/export | **done** |
| D | Player: balance/mono/bass, saved EQ profiles, smart shuffle, new visualizers, art-reactive background, shortcut reference | **done** |
| E | Installable PWA (manifest, icons, service worker for the app shell and an offline page) | **done** |
| F | Playlists: folders, M3U/XSPF/JSON export, import, version history | **done** |
| G | Rooms: reactions, host moderation | **done** |
| H | Search: recent searches, suggestions, filters | **done** (filters already existed; live results serve as suggestions) |
| I | Performance (virtualized long lists) and a second security pass | **done** |
| J | Docs, API reference, CHANGELOG, tests | **done** for A–I |

## 4. Progress log

(Each entry: what changed, how it was verified.)

### A — Synced lyrics (done)
- `packages/shared/src/lyrics.ts`: LRC parser (multi-timestamps, `[offset]`, enhanced word tags), binary-search line lookup, title/artist clean-up for lookups. 8 unit tests.
- `server/services/lyrics.ts` + `GET /api/v1/lyrics`: artist lyrics first, then LRCLIB (`/get` exact signature, then `/search` with best-version scoring), 24 h cache (6 h for misses), in-flight de-duplication, 7 s timeout, 503 on outage, rate limit 240/h, `LYRICS_PROVIDER=none` switch.
- `components/lyrics.tsx`: follow-along (rAF-interpolated position, works with YouTube's 250 ms polling), tap-to-seek, manual scroll pauses following, per-song timing offset, mismatched-recording detection, embedded tags for local files (USLT/SYLT via music-metadata, on device), opt-in online lookup for local files, skeleton/empty/error/instrumental states.
- Now Playing lyrics view (beside art/video on desktop, below on phones, full screen); global side panel hidden on Now Playing.
- Verified: typecheck, 39 unit tests, production build, 19/19 browser tests (new `e2e/lyrics.spec.ts`), manual screenshots on desktop and phone with live YouTube chart songs.

### B — World-aware intelligence (done)
- `packages/shared/src/algorithms/world-features.ts`: genre normalization shared by catalog and providers, genre priors (energy/valence/danceability/acousticness/BPM) for world songs, mood→genre hints, `buildForYou` ranker (recent/repeat filter, per-artist cap, no back-to-back artist with a repair pass, new-artist share, day-stable seed). `youtubeTopicGenre` maps YouTube music topics to genres (same quota cost). 7 unit tests.
- DNA merges world plays (`worldSignals`), top artists link to YouTube/Audius pages.
- `server/services/foryou.ts` + `GET /recommendations/for-you`: candidates from played artists (YouTube uploads, Audius tracks), Audius related artists, followed artists, genre charts, region chart; cold start falls back to charts; 30-minute per-user cache; DJ sets over 12 minutes excluded.
- Vibe over the world catalog (Audius search, budgeted YouTube search, genre charts incl. mood-implied genres), ranked by genre-prior fit.
- UI: Daily Mix card + "Discover something new" + "Because you listen to…" on Home; Discover tab and Vibe results with world songs and "Save as playlist"; top bar backdrop on scroll.
- Verified: typecheck, shared unit tests, new `e2e/intelligence.spec.ts`, screenshots (desktop + phone), full browser suite 21/21 (plugin test needed one rerun: known flake on the first compile after a dev restart), production build.
- Security fix found while testing: per-account sign-in lockout counted successful sign-ins too; now counts wrong passwords only (new test in `e2e/api-security.spec.ts`).

### C — Personalization (done)
- Tailwind `white` now maps to the theme's `ink` (`--color-white: rgb(var(--ofy-ink))`), so ~110 overlay/hover utilities work on light themes; `snow` is always-white for text on artwork/gradients (genre tiles, mood pills, Wrapped slides). Scrollbars, sliders and skeleton shimmer use `ink` too.
- Shared `themeSchema` (optional `ink`/`line`/`danger`/`success`/`scheme`, `#RRGGBBAA`), new themes Daylight and Paper.
- `lib/appearance.ts`: resolve theme + accent (auto `accent-fg` by WCAG contrast) + interface size; applied on `<html>`, cached, re-applied by an inline pre-paint script; mobile `theme-color` follows the theme.
- Settings → Appearance: previews with light/dark labels, accent presets + color picker + contrast warning, interface size, theme import (validated) / export, remove imported theme. Settings schema gains `accent`, `density`, `customTheme`.
- Verified: typecheck, new `e2e/appearance.spec.ts` (switch, persistence before hydration, accent, size, export download, import valid/invalid), screenshots of Home/World/Album/Now Playing/Settings in Daylight and Paper.

### D — Player and audio (done)
- Engine: low-shelf bass (110 Hz) ahead of the EQ; mono downmix node and stereo panner after the master; `preload()` loads the next track on the idle deck and `load()` swaps to it with no network wait (crossfade reuses it). The stored `gapless` setting was unused before — now wired (player preloads in the last 20 s for catalog/Audius).
- Player: bass/balance/mono per device (persisted locally), smart shuffle (`packages/shared/src/algorithms/shuffle.ts`, 4 unit tests), Media Session `setPositionState` and ±10 s seek actions, sleep timer fade-out (pauses before restoring volume, cancel restores volume).
- UI: Sound panel with EQ profiles (account setting `eqProfiles`, max 12), bass, balance, mono; Settings → Playback gapless switch; visualizers Spectrum and Particles; `ArtBackdrop` reacting to bass; shortcuts 0–9, Y, N in the reference dialog.
- Bug fixed: radial visualizer canvas covered the visualizer tabs and intercepted clicks (now `pointer-events: none`).
- Bug fixed (found by a failing world test): `cached()` stored partially failed Audius/YouTube answers for the full TTL (up to 1 h); now 1 minute.
- Full browser suite: 23/23 (two failures on the first run were my EQ label rename — reverted — and the caching bug above).
- Verified: typecheck, 42 shared unit tests, new `e2e/player-audio.spec.ts` (next stream requested before the end, next song starts, settings persist after reload), screenshots of Spectrum, Particles and the Sound panel.

### E — Installable app (done)
- `app/manifest.ts` (standalone, icons 192/512 + maskable 512 generated from the logo, shortcuts), `public/sw.js` (cache-first for hashed build assets, icons and cover art; network-first pages with last-copy offline fallback; API and audio never cached; versioned caches with trimming), `/offline` page, `components/pwa.tsx` (production-only registration, install prompt button in the sidebar, offline/online notices).
- Verified: `e2e/pwa.spec.ts` (manifest, icons, sw, offline page) on dev; against a production build (`next start`): service worker registered and controlling, visited page served offline, unvisited page → offline screen.

### F — Playlists (done)
- Migration `0005_playlist_folders_history`: `Playlist.folder`, `PlaylistRevision` (snapshot JSON, author, summary; cascade on delete).
- `server/services/playlist-history.ts`: `withRevision` (baseline "Original version" before the first change, snapshot after each change, 50-version cap), restore (skips songs no longer available, records the restore itself). Wired into add/remove/move/rename/description.
- `packages/shared/src/playlist-io.ts`: M3U/XSPF/CSV (formula-injection safe)/JSON export; import parser for OpenFy JSON, M3U, CSV by header names (Spotify-export style included), plain text and links; unsupported links reported. 7 unit tests.
- Import service: exact refs verified (YouTube prefetched 50 per quota unit), "Artist - Title" matched against catalog → Audius → YouTube (max 15 searches, budgeted), max 100 searches/import, unmatched lines returned.
- UI: export dialog, version history dialog with restore, import dialog (sidebar + Playlists page), folder field with suggestions, folder groups in the sidebar.
- Bug fixed while testing: menus closed on any scroll event on the page (also broke menus while lyrics auto-scrolled); now close only when their button moves.
- Verified: typecheck, unit tests, new `e2e/playlist-tools.spec.ts` (folder, history + restore, M3U/JSON export, JSON round-trip import, text import with an unsupported link), migration applied on dev.
- Flaky plugin test investigated: real race in the plugin host (events emitted before a slow-loading plugin subscribed were lost). `events.subscribe` now delivers the current track/state immediately. Plugin test passes repeatedly.

### G — Listening Rooms (done)
- Room state machine (`apps/realtime/src/rooms.ts`): `kick` (host only, banned for the room's lifetime), `transferHost`, `deleteMessage` (author or host), `react` (members only, fixed emoji set `ROOM_REACTIONS` in shared). 4 new unit tests (9 total).
- Socket events `member:kick` (disconnects all of the member's sockets with a fatal error), `room:host`, `chat:delete`, `reaction:send` → ephemeral `room:reaction` (rate-limited with the socket bucket).
- UI: floating reactions over the now-playing card, reaction bar, host menu per listener (Make host, Remove), delete buttons on chat messages, fatal-error screen when removed.
- Bug fixed: chat auto-scroll used `scrollIntoView` and scrolled the whole page on every message.
- Verified: realtime unit tests, extended `e2e/rooms.spec.ts` (delete message, reaction seen by the other listener, host handover both ways, removal with the removed listener told).

### H — Search (done)
- Found while auditing: the top-bar search updated the URL 250 ms after each keystroke and the results page then ran a YouTube search (100 quota units) for every partial query; the Rooms/Battles song picker did the same. Now Audius/OpenFy results stay live and YouTube runs only when the query settles. `world/search` accepts `audius=0` / `youtube=0`.
- Recent searches (device-only, max 12, remove/clear) on the empty Search page. Type filters (All/Songs/Artists/Albums/Playlists/People) already existed; live results while typing act as suggestions.
- Verified: new `e2e/search.spec.ts` (one YouTube request for a query typed letter by letter; recent search shown and removed).

### I — Performance and security pass (done)
- `lib/use-window.ts`: windowed rendering inside the main scroll area for fixed-height rows (threshold 150, overscan 20), used by `TrackList` (playlists, Liked Songs…) and the Local Files list. `e2e/long-lists.spec.ts`: 198-row playlist renders < 150 rows, scrolling reaches row 198.
- Security review of everything added in this branch: lyrics (fixed upstream host, input caps, rate limit, server-side so listener IPs aren't sent), for-you/vibe (auth, rate limits, YouTube budget), playlist import (auth, 10/h, 300 KB, budgeted YouTube, provider verification of every reference), export (visibility check, sanitized filename, CSV formula-injection protection), revisions (editors view, owner restores), themes (regex-validated tokens, server schema), rooms (server-side host checks, fixed reaction set), service worker (never caches API/audio; pages hold no personal data).
- New hardening: JSON bodies capped at 1 MB (`413 too_large`), streamed with the cap enforced (`e2e/api-security.spec.ts`).
- `pnpm audit --prod`: 8 → 3. Overrides for postcss (≥8.5.23) and ws (≥8.23.0). Remaining: deepmerge-ts and effect (Prisma CLI tooling only), zod 3 memory issue (mitigated by the body cap; needs a zod 4 migration — see "Next").

### J — Documentation (done for A–I)
- CHANGELOG → 1.2.0 (New / Changed / Fixed / Performance / Security), README features and status, ROADMAP, API reference (lyrics, for-you, vibe, playlist tools, world search params, realtime events), ENVIRONMENT (`LYRICS_PROVIDER`), THEMES (rewritten).

## 5. Verification summary (branch head)
- Type checking: clean across the monorepo.
- Unit tests: 61 (shared 49, realtime 9, plugins 3).
- Browser tests: 28/28 on the local stack (new: lyrics, intelligence, appearance, player-audio, pwa, playlist-tools, search, long-lists; extended: rooms, api-security).
- Production build: passes; service worker checked against `next start`.
- Bugs found and fixed along the way: sign-in lockout counted successful sign-ins; visualizer canvas blocked its own tabs; partial world answers cached for an hour; menus closed on any page scroll; plugins missed the current track when they loaded late (cause of a flaky test); chat scrolled the whole page; YouTube quota spent on every partial search query; unused `gapless` setting.

## 6. Not started / next
Asked for in the brief but not done in this pass (each needs its own design and verification):
- A full visual redesign of every screen. This pass kept the existing design system and polished what it touched (light themes, Now Playing lyrics layout, Daily Mix, rooms, top bar).
- Artist Studio expansion: release scheduling, audience analytics, verification workflow.
- Plugin registry/marketplace, plugin updates and UI panels; desktop app (the PWA covers installation).
- Multi-instance scaling (Redis rate limits + Socket.IO adapter); full-text search indexes; zod 4 migration.
- Social: profile themes, private-room invitations beyond invite links, room discovery improvements.
- Wrapped share cards as images; music calendar / release tracker; listening goals; webhooks.
- Local library: tag editing, folder organisation, relocating missing files, library backups.
- Automatic BPM/key analysis for uploads; email verification and password reset (needs SMTP); offline playback of streamed music.

## 7. Round 2 (after v1.2.0, branch `next/youtube-first`, released as **v1.3.0** on 2026-12-02)
Asked for by the owner after 1.2.0: all music from YouTube with Audius optional, the YouTube player hidden behind OpenFy's own player, an AI assistant that "helps with many things", AI transcription of songs for lyrics, and a proxy so restricted networks can't block music.

| # | Request | Outcome |
|---|---|---|
| K | YouTube as the only source, Audius optional | Done. Per-listener setting (`settings.audius`, null = server default), server default `AUDIUS=optional\|on\|off`, every world-catalog request carries `audius=1\|0`. New YouTube-only content so the catalog isn't thin without Audius: other countries' charts (1 quota unit each), genre pages from YouTube's official music topics (`search topicId`, one search per genre kept 2 days on disk), YouTube song/artist/genre radio, Daily Mix and Vibe from YouTube genres. |
| L | Hide the YouTube player, keep only OpenFy's | **Declined as asked** — YouTube's API terms require the embedded player to stay visible (≥ 200 × 200, nothing on top) and forbid separating audio from video; breaking them risks the API key and the whole source. Done instead: YouTube's controls and captions off (`controls=0`, `cc_load_policy=0` plus the captions module unloaded), all control from OpenFy's player bar, and — as the owner then suggested — the video shown 1:1 like cover art (Now Playing's cover, a 240 × 240 sidebar square, a 200 × 200 phone square beside the live lyrics), with no OpenFy chrome around it; the 332 px column removed. YouTube's own logo/title overlays can't be removed, covered or cropped. |
| M | AI assistant | Done, optional (`ANTHROPIC_API_KEY`). Claude via the Messages API + tool use (tool runner, streaming, `fallbacks: "default"`), loop on the server, 12 tools scoped to the signed-in listener; NDJSON stream to the browser, which runs player actions itself. Messages API rather than Managed Agents: the tools only touch OpenFy's own data (no sandbox needed) and conversations shouldn't be stored by a third party beyond normal API retention. Daily caps per listener and per server, persisted. Not verified against the live API here (no key in this environment): the request shapes are checked by the SDK's types; the browser side is tested with a scripted stream. |
| N | AI transcription for lyrics | Done for local files and OpenFy uploads: Whisper base in the browser (transformers.js 4.3.2 from a pinned jsDelivr URL, WebGPU or WebAssembly), cleaned into timed lines (`transcriptToLines`, unit-tested) and kept on the device. Verified end to end in Chromium on a public-domain speech sample (model download + transcription ≈ 70 s, WebAssembly). Not possible for YouTube (no access to its audio) and not for Audius (its streams come from servers the CSP doesn't let scripts read). The npm package was rejected: it pulls `onnxruntime-node` (548 MB) into the server image for a browser-only feature. |
| O | A proxy against network blocks | **Declined** — relaying YouTube's player or streams through OpenFy's server means extracting and retransmitting its audio and video (against YouTube's terms, and the server would pay for all that traffic). Relaying Audius audio instead was checked too: Audius' API Terms (2 July 2025) forbid making "the functionality of the API available to any third party through any means" and allow only "session-based caching" of content, so no relay is offered for it either. Metadata, search, charts and lyrics already go through the server. A VPN on the listener's own device is the route that doesn't involve OpenFy (subject to the network's own rules). |

Bugs found and fixed in this round: the daily YouTube search budget reset on every restart (with auto-stopped machines it could exceed YouTube's real 100-a-day limit and break YouTube until the next day); the budget day didn't follow YouTube's Pacific-time reset; "nothing found" was shown when the search limit was reached; `pnpm -s typecheck` hides type errors (use `pnpm typecheck`).

Open item found while checking Audius' API Terms: they allow only session-based caching of content
("any cached content ... must become inaccessible and unavailable upon termination of the respective
session"). OpenFy (since 1.0) caches Audius API answers in server memory for up to 15 minutes, shared
by listeners, and stores Audius track metadata (title, artist, artwork URL) when a track is saved,
played or added to a playlist. Whether that counts as caching "content" isn't clear from the terms;
to be safe, either confirm with Audius or change it to keep only track ids and fetch metadata per
session. Audius is off by default since this round, which limits the exposure meanwhile.
