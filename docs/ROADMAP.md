# Roadmap & implementation status

Status as of v1.5.1. "Done" means implemented and exercised by unit or end-to-end tests or manual verification in a browser.

## Done
- Monorepo (pnpm), Prisma/PostgreSQL schema + migration, zero-setup embedded Postgres for development
- Original CC0 demo catalog for development and demo instances (33 synthesized tracks, 9 fictional artists) with real BPM/key; generative cover art. Production instances start without it (`prod:init`, `prod:remove-demo`)
- Auth (scrypt, hashed session tokens), CSRF Origin checks, RBAC, scoped API tokens, rate limiting, audit & error logs
- Catalog browsing: home, explore, genres, moods, search, albums, artists, charts, trending
- Player: real audio, range streaming, queue editing (reorder/remove/play-next), shuffle, repeat, crossfade, 10-band EQ + presets, normalize, speed, keyboard shortcuts, Media Session, mini/expanded/full-screen, persistent playback, resume queue after reload, session history, lyrics/details panels
- Visualizer (radial/bars/wave)
- Library (liked, albums, artists, playlists, history), playlists (create/edit/delete/reorder/collaborative/duplicate), smart playlists
- DNA, Discover, Radio (endless), Vibe (EN/ES), Mix (Camelot/BPM/energy), Stats, Wrapped
- Social: follows, feed, profiles, people suggestions, Rooms (realtime), Battles, notifications, reports
- Local files: import, tags & art, duplicates, local playlists, private history
- Admin/Studio: overview & health, users/roles/suspension, catalog CRUD, uploads with licensing, review queue, moderation, logs, storage & licensing stats
- Premium plans modelled (shown as "coming soon" in production; a demo provider for development), settings, data export, account deletion
- YouTube Music as the main source (top songs per country, search, artist pages; videos shown as songs) with OpenFy's own player around YouTube's official one; world songs in Listening Rooms and Battles
- World catalog in playlists (mixed with OpenFy tracks), world plays in stats and Wrapped, following Audius artists, world radio, sleep timer
- World catalog: a large browsable music database from the Audius open network (charts per genre, search, artists, playlists, full streams through the OpenFy engine) plus YouTube music charts and search with an API key
- YouTube / YouTube Music / SoundCloud links in the queue via the official embedded players (link import, optional YouTube search with an API key, saved items); oEmbed metadata only, no audio downloading or proxying
- Plugins (sandbox + permissions + 3 examples), themes (6, dark and light, with personal accent/size and import/export), public API docs, Docker files, CI workflow
- Synced lyrics for every source (artist, file tags, LRCLIB), lyrics view on Now Playing
- World-aware intelligence: Daily Mix with reasons, DNA and Vibe from YouTube Music and Audius listening
- Gapless playback, bass/balance/mono, saved EQ profiles, smart shuffle, spectrum and particle visualizers
- Installable PWA with offline app shell
- Playlist folders, version history with restore, export (M3U/XSPF/CSV/JSON) and import
- Room reactions and host moderation (handover, removal, message deletion)
- Windowed rendering of long lists; 1 MB JSON body cap
- YouTube Music as the main source (country charts, genre pages, YouTube radio) with Audius optional per listener; a minimal YouTube player controlled from OpenFy's player bar
- Optional music assistant (Claude, Anthropic API) with tools for search, playback, playlists and player control; daily caps
- On-device AI lyrics transcription (Whisper in the browser) for local files and OpenFy uploads
- Provider registry with per-source capabilities and rules, queue isolation for sources that can't be mixed
- SoundCloud through its official API (search, creators, playlists, scenes, related, Connect with OAuth 2.1 + PKCE), widget-only playback in SoundCloud-only queues, attribution; verified against a documented-API stand-in (no real credentials yet)
- Universal search (tabs, cross-source ranking, filters, sorting, local files, SoundCloud), Discover scenes, new home page sections
- Player favourite/add-to-playlist for every source, related music, local waveforms; playlist covers, pins, find, recommendations
- Local files: recently added, file info, imported .lrc lyrics; custom display edits; room QR invites; monthly timeline and recap card; AI DJ sessions

- Command palette, genre picks for new listeners, phone swipe gestures, page error/loading boundaries, browser error reporting, ESLint in CI, axe-core accessibility checks, dependencies without known advisories (zod 4)

## Next
- SoundCloud: verify against the real API once an app is registered (Artist Pro); confirm with SoundCloud that saved SoundCloud bookmarks may keep their titles (see docs/PROVIDERS.md → Open questions)
- Audius API Terms (July 2025) allow only session-based caching: confirm with Audius whether the server-side cache of Audius answers and the stored metadata of saved Audius tracks are fine, or keep only track ids (see docs/TRANSFORMATION.md §7)
- Payment provider integration (Stripe/Mollie/Open Collective) and plan-gated perks
- Shared rate limiting & Socket.IO adapter (Redis) for multi-instance deployments
- Transcoding pipeline (normalize uploads to Opus/AAC ladders, loudness analysis for true ReplayGain)
- Automatic BPM/key/energy analysis for uploads (currently entered by the uploader)
- Desktop app (`apps/desktop`, Tauri) with OS-level local library access
- Plugin UI panels; signed plugin registry
- Podcasts/long-form
- Email verification & password reset (needs SMTP); OAuth/OIDC sign-in
- Full-text search (Postgres `tsvector`/trigram indexes) for large catalogs
- Shared lyrics timing corrections; YouTube artist "related" picks without search quota
- Offline playback of streamed music (only local files play offline today; the app itself is installable and opens offline)
- World catalog: smart-playlist rules for world tracks; YouTube Music albums and playlists (needs playlist ids from the Data API)
- External items: YouTube playlists and SoundCloud sets as pasted links; custom display edits synced between devices
