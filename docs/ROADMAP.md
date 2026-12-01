# Roadmap & implementation status

Status as of v1.1.0. "Done" means implemented and exercised by unit or end-to-end tests or manual verification in a browser.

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
- Plugins (sandbox + permissions + 3 examples), themes (4), public API docs, Docker files, CI workflow

## Next
- Payment provider integration (Stripe/Mollie/Open Collective) and plan-gated perks
- Shared rate limiting & Socket.IO adapter (Redis) for multi-instance deployments
- Transcoding pipeline (normalize uploads to Opus/AAC ladders, loudness analysis for true ReplayGain)
- Automatic BPM/key/energy analysis for uploads (currently entered by the uploader)
- Desktop app (`apps/desktop`, Tauri) with OS-level local library access
- Plugin UI panels; signed plugin registry
- Podcasts/long-form
- Email verification & password reset (needs SMTP); OAuth/OIDC sign-in
- Full-text search (Postgres `tsvector`/trigram indexes) for large catalogs
- Offline playback of streamed music (only local files play offline today; the app itself is installable and opens offline)
- World catalog: smart-playlist rules for world tracks; YouTube Music albums and playlists (needs playlist ids from the Data API)
- External items: SoundCloud search (needs an approved SoundCloud API app), YouTube/SoundCloud playlists and sets, mixing external items into OpenFy playlists
