# Changelog

## 1.5.1 — 2026-12-03

### Fixed
- YouTube: commands given while its player was still loading — pausing it when you switch to another song or source, seeking to a listening room's position, playing — failed with "pauseVideo/seekTo is not a function" and were lost, so a YouTube song could keep playing behind the next one (even behind a SoundCloud song, which must always play on its own). They're now held until the player is ready, and YouTube and SoundCloud pause themselves if they start while another source is active. Found by 1.5.0's browser error reporting during the post-release checks.
- A response that arrives cut off (an unstable connection, an error page from a proxy) is now an error the page handles instead of empty data: Home's "For you" section crashed the whole page this way. Now that section is skipped and the rest of the page keeps working. Also found by the browser error reporting, in a local run.

## 1.5.0 — 2026-12-03

### New
- **Command palette** (Ctrl/⌘ K, or the ⌘ button in the top bar): go to any page, scene or genre, open or play your playlists, search, and control the player (play/pause, next/previous, shuffle, repeat, mute, sleep timer, queue, lyrics, Now Playing, radio from the song, like) from the keyboard.
- **Pick your genres**: new listeners choose up to eight genres and scenes; until they've listened a little, their Daily Mix starts from popular songs in those genres ("Because you picked Latin"). Editable in Settings → Favourite genres.
- **Swipe on phones**: swipe the mini player left/right to change songs and up to open Now Playing; swipe the Now Playing artwork on touch screens.
- **Browser errors in the admin error log**: crashed pages, uncaught errors and rejected promises are reported (message, short stack and page path without its query string; rate limited), so problems in production show up under Admin → Error logs.

### Changed
- A crashed page now shows a retry inside the page while the player and navigation keep working; pages show a loading skeleton while their code loads.
- Pages load 15–20 kB less JavaScript than in 1.4.0 (Home 251 → 232 kB, Search 236 → 220 kB): the shared package is marked side-effect free, so code a page doesn't use (validation schemas, for one) stays out of the browser, and the assistant chat, the lyrics panel and the playlist import dialog load the first time they're opened.
- The embedded database uses a single Prisma connection (`connection_limit=1`): its socket server could interleave the protocol messages of concurrent connections ("portal does not exist"). Self-hosters using the embedded database should update `DATABASE_URL` (see ENVIRONMENT.md).

### Fixed
- Private session: the server now also refuses to record YouTube and Audius listens while it's on, so a tab that hasn't noticed the switch (turned on from another device) can't add them to history, stats or recommendations.
- Accessibility (axe-core, WCAG 2.1 AA): white text on SoundCloud orange (now black, 6.5:1), unlabelled duplicate avatar links in Community, an inline link distinguished by colour only, low-contrast "Playing from" text, and buttons whose accessible names didn't include their visible text (queue rows, the phone mini player).

### Security
- zod 4.6.7 (memory exhaustion advisory in zod 3) and fixed versions of Prisma's tooling dependencies (effect, deepmerge-ts): `pnpm audit --prod` reports no known vulnerabilities.

### Development
- ESLint (Next.js Core Web Vitals and TypeScript rules, React Hooks rules as errors) with `pnpm lint`, run in CI; the code base passes with no warnings.
- Accessibility checks (`e2e/accessibility.spec.ts`) on 15 pages.

## 1.4.0 — 2026-12-02

### New
- **Music providers as a registry** (`packages/shared/providers.ts`): every source — OpenFy catalog, your files, YouTube Music, Audius, SoundCloud — declares its playback method (OpenFy's engine or the provider's official player), what the server and listeners need, its capabilities and its rules (mixing with other sources, audio processing, offline, how long the server may keep its data, attribution). `GET /api/v1/providers` shows them with this server's configuration. See docs/PROVIDERS.md.
- **SoundCloud through its official API** (needs `SOUNDCLOUD_CLIENT_ID`/`SOUNDCLOUD_CLIENT_SECRET`; SoundCloud requires Artist Pro to register an app): search for tracks, creators and playlists with sorting and SoundCloud's own pagination, creator and playlist pages, underground scenes, related tracks and SoundCloud radio. Songs play only in SoundCloud's official widget, in **SoundCloud-only queues** (its API terms rule out mixing with other services), with attribution everywhere (uploader, link to the track, the official "Powered by SoundCloud" logo) and session-only caching. **Connect SoundCloud** (OAuth 2.1 + PKCE) shows a listener's likes and playlists, fetched live; disconnecting revokes and deletes the tokens at once. Without credentials: an honest setup state, SoundCloud's own search as a link, and pasted links still play.
- **Universal search** with tabs (All, Songs, Artists, Albums, Playlists, Local files, SoundCloud, People): songs from OpenFy, YouTube Music and Audius ranked together, source and length filters, sorting, a top result, artists from every source, your own playlists, files on this device, suggestions, recent searches and artists you looked up (kept on the device).
- **Discover**: 16 underground scenes (phonk, Brazilian funk, hardtekk, techno, house, trap, drum & bass, remixes, DJ sets…) from YouTube Music, Audius and SoundCloud, and rising artists.
- **New home page**: today's date, Continue listening, Recently played across catalog and world plays, Explore by genre, Underground and SoundCloud discoveries, Featured creators and albums, your recent activity, and a "Start here" panel for new listeners instead of empty shelves.
- **Player**: favourite (like or save to library) and add to playlist for the song playing, wherever the provider allows it; a Related tab and Start radio for every source on Now Playing; real waveforms for local files.
- **Playlists**: custom covers, pinned playlists, find and sort, find within a playlist, "songs that fit this playlist", and adding songs from YouTube Music and Audius.
- **Local files**: recently added, file info (format, bitrate, sample rate, tags, inferred tags), and your own `.lrc` or text lyrics.
- **Custom display (mods)**: your own title, artist or cover for any song, on your device only, with an "edited" mark that shows the original.
- **Rooms**: invite by QR code, code or link, with system sharing.
- **Statistics**: a month-by-month timeline and recently discovered artists; Wrapped gets a shareable recap card (PNG drawn on the device).
- **AI DJ**: themed listening sessions and genres to try next, from OpenFy's own engine.

### Changed
- Sidebar: Discover and SoundCloud; library links as compact chips so playlists keep their room. Phone tab bar: Home, Search, Discover, Library, Rooms.
- Midnight (the default theme) uses a deeper near-black base and layered charcoal surfaces.
- SoundCloud links pasted on the YouTube & SoundCloud page now play in their own queue, like SoundCloud search results.

### Fixed
- "Add songs" on a playlist only searched the OpenFy catalog, which is empty on servers without uploads; it now finds YouTube Music and Audius songs too.
- "Added to queue" was shown even when a song couldn't join the queue.
- The top bar dropped the search results tab while typing.

### Database
- Additive migrations: `0006_provider_connections` (sealed listener tokens for provider accounts) and `0007_playlist_covers` (`Playlist.coverUrl`).

### Security
- SoundCloud credentials and listener tokens stay on the server; tokens are sealed with AES-256-GCM under a key derived from the client secret. The OAuth state and PKCE verifier travel in a sealed, HTTP-only, 10-minute cookie scoped to the SoundCloud endpoints; the callback checks the state and the signed-in user.
- Playlist covers are checked by magic bytes and size; replaced covers are deleted from storage.

## 1.3.0 — 2026-12-02

### New
- **YouTube Music first; Audius optional.** YouTube Music is now the source of the world catalog, home, search, Daily Mix, Vibe, radio, rooms, battles and playlist import. Audius (independent artists) is off by default and one switch away in **Settings → Music sources**; servers choose the default with `AUDIUS=optional|on|off`. Without a YouTube key Audius stays on, as the only source.
- **More YouTube Music**: charts from other countries next to yours, and **genre pages** (Pop, Latin, Reggaeton, Hip-Hop/Rap, R&B/Soul, Rock, Electronic, Alternative, K-Pop & Asia, Reggae, Country, Jazz, Classical, Christian & Gospel, Metal, Lo-Fi) with the most-viewed music of the last four months.
- **YouTube radio**: endless stations from any YouTube song, artist or genre (more from the artist, the genre's popular songs and your country's chart), and autoplay keeps going that way when your queue ends with a YouTube song.
- **The YouTube video as square cover art, without YouTube's interface**: YouTube's controls and captions are off and OpenFy's player bar controls everything. The video is shown 1:1 like an album cover — in the cover's place on Now Playing, at the bottom of the sidebar on large screens (the page gets its full width back), and beside the current lyrics above the player bar on phones — always visible and never covered, as YouTube requires (at least 200 × 200). YouTube itself may still show its logo or title for a moment when a video starts or pauses.
- **Music assistant** (optional, needs `ANTHROPIC_API_KEY`): a chat that finds and plays music, makes playlists, adds to them, controls the player (pause, skip, shuffle, sleep timer), opens pages and explains songs and the app. Built on Claude through the Anthropic API with tool use; every tool acts only on the signed-in listener's data. On its own page and as a side panel on large screens. Daily limits per listener (`AI_MESSAGES_PER_USER_PER_DAY`, 20) and per server (`AI_MESSAGES_PER_DAY`, 300). OpenFy doesn't store the chat (the browser keeps it for the session), local files are never sent, and lyrics are never reproduced in full.
- **AI lyrics transcription** for local files and OpenFy uploads without lyrics: Whisper runs in the browser (transformers.js, WebGPU or WebAssembly), so the audio never leaves the device. The model downloads once from Hugging Face (about 80–200 MB); the timed result is kept on the device and marked as automatic. Not available for YouTube (no access to its audio) or Audius songs.

### Changed
- YouTube search results are kept 24 hours (was 6) and, with genre pages, survive restarts (`CACHE_DIR`). The daily search count follows YouTube's own day (Pacific time) and is no longer reset by restarts or auto-stopped machines, which could exhaust the real quota.
- When today's YouTube searches are used up, search says so (instead of "nothing found") and points to what still works.
- The player column next to the page (used while a YouTube song played) is gone; the queue, lyrics and details open in the regular side panel.

### Security
- The CSP allows WebAssembly compilation (`'wasm-unsafe-eval'`), `blob:` scripts (ONNX Runtime's loader) and, only for transcription, two exact pinned jsDelivr paths and Hugging Face's hosts. Scripts already allowed `'unsafe-inline'`, so no new way to run injected code is added.
- The Anthropic key is read only on the server; assistant usage is capped per listener and per day, with counts that survive restarts.

## 1.2.0 — 2026-12-02

### New
- **Synced lyrics for every song** — YouTube Music, Audius, OpenFy uploads and local files. The current line is highlighted and follows the music (smooth timing even with YouTube's player), tapping a line jumps there, scrolling by hand pauses following, and each song's timing can be nudged earlier or later. Lyrics come from the artist, from a local file's own tags (read on your device), or from the open LRCLIB database through the OpenFy server (your IP never reaches it; local files only when you opt in). Timed lyrics made for a different recording (e.g. a music video with an intro) are shown untimed unless you ask for the timing anyway. Turn lookups off with `LYRICS_PROVIDER=none`.
- **Lyrics view on Now Playing**: lyrics beside the cover art or the YouTube video on large screens, under it on phones, also in full screen.
- **Your Daily Mix and "Made for you" on Home**, built from what you actually play on YouTube Music and Audius: more from the artists you play, artists similar to them, new songs from artists you follow, what's trending in your genres and what's popular in your country. Every song says why it was picked ("Because you like…", "New from…", "Popular in Spain"). At most two songs per artist, never the same artist twice in a row, about 40% artists you haven't played, nothing you played this week; the order stays stable for the day. Plus "Discover something new" (only new artists) and "Because you listen to…" shelves. Save any mix as a playlist.
- **OpenFy DNA includes YouTube Music and Audius listening**: genres, top artists (linked to their pages), sound profile and listening patterns now reflect everything you play.
- **Describe a vibe searches the world catalog**: words like "reggaeton para el gym" or "música tranquila para estudiar" find YouTube Music and Audius songs (matching words, plus the charts of the genres that fit the mood), ranked by how well they fit, at most two per artist, songs rather than hour-long mixes. Save the result as a playlist.
- YouTube songs get a genre from YouTube's own music topics (Latin, Hip-Hop/Rap, Pop…), used in DNA, Vibe and recommendations.
- **Light themes**: Daylight and Paper join the four dark themes. Every surface, overlay, scrollbar and slider adapts (themes can now set `ink`, `line`, `danger`, `success` and `scheme`).
- **Gapless playback**: near the end of a song the next one (OpenFy catalog or Audius) loads on the engine's second deck, so it starts the moment the current one ends instead of waiting for the network. On by default; Settings → Playback. (The setting existed before but did nothing.)
- **More sound controls** in the Sound panel: a dedicated bass boost, stereo balance and mono (for one earbud or one-sided hearing), kept per device; **saved EQ profiles** with your own names, synced to your account.
- **Smart shuffle**: random, but the same artist doesn't come up twice in a row when another order allows it, and prolific artists are spread evenly.
- **New visualizers**: Spectrum (smooth log-frequency curve with falling peaks) and Particles, plus a Now Playing background that breathes with the bass.
- New shortcuts: **0–9** jump to 0–90% of the song, **Y** toggles lyrics, **N** opens Now Playing. Lock-screen controls get ±10 s seeking and a live position bar.
- The sleep timer fades the music out over its last 15 seconds instead of cutting it off.
- **Playlist folders**: group your playlists into folders (Edit details → Folder); the sidebar shows them as collapsible groups.
- **Playlist version history**: every add, removal, move, rename or description change saves a version; open *Version history* from the playlist menu to see who changed what and restore any earlier version (the current one stays in the history). Up to 50 versions per playlist.
- **Export playlists** as M3U (media players), XSPF (VLC), CSV (spreadsheets, other services) or OpenFy JSON (exact backup), and **import** an OpenFy JSON file, an M3U/CSV file or a plain list of "Artist - Title" lines and links. Songs are matched with the OpenFy catalog, Audius and — within the server's YouTube search budget — YouTube Music; anything not found is listed so nothing is silently lost.
- **Listening Rooms: reactions and moderation.** Send emoji reactions that float up for everyone in the room; the host can hand the room over to another listener, remove someone (they can't rejoin while the room is open) and delete chat messages; everyone can delete their own messages.
- **Recent searches** on the Search page (kept only on this device), with one-tap remove and clear.
- **Install OpenFy as an app** (desktop and mobile): web app manifest with regular and maskable icons, launcher shortcuts (Search, World catalog, Local files, Now playing), an "Install app" button where the browser supports it, and a service worker so the app opens offline — pages you've visited load from the device, others show an offline screen that points to your local files. API responses and audio are never cached by the service worker. You're told when you go offline and when you're back.
- **Personal appearance** in Settings: theme previews, a custom accent colour (presets or any colour, with a warning when it's hard to read), interface size (compact, default, large), and theme **import/export** as JSON files. The saved look is applied before the page paints, so there's no flash of the default theme, and the mobile browser bar follows the theme.

### Changed
- Now Playing no longer opens the global side panel next to its own queue/sound/details panel.
- The top bar gets a solid backdrop once the page scrolls under it (content no longer shows through the logo and search on phones).
- AI Music's Discover tab leads with picks from the world catalog; catalog picks follow when the instance has its own catalog.

### Fixed
- The visualizer canvas on Now Playing extended over the visualizer tabs and swallowed clicks on them.
- Plugins that finished loading after a song had started never learned what was playing until the next song; subscribing to player events now delivers the current track and state right away. (This was also the cause of an intermittent plugin test failure.)
- New chat messages in a Listening Room scrolled the whole page; now only the chat scrolls.
- Menus closed on any scroll anywhere on the page (so lyrics following the music or a tiny settle scroll after the click closed them); they now close only when their button actually moves.
- A brief Audius or YouTube hiccup could leave world-catalog sections (playlists, artists, the YouTube chart) empty for up to an hour, because the partial answer was cached; partial answers are now retried after a minute.

### Performance
- Searching as you type no longer spends YouTube quota on every partial query: OpenFy and Audius results stay live while typing, and YouTube Music is searched once the query settles (1.2 s on Search, 1 s in the Rooms/Battles song picker). Before, typing one song title could use a large part of the server's daily search budget.
- Long lists (big playlists, Liked Songs, local libraries with thousands of files) render only the rows near the screen, so they open and scroll smoothly at any size.

### Security
- API requests with JSON bodies over 1 MB are rejected with `413` before being read into memory (also mitigates oversized-input attacks on validation).
- Dependency audit: patched PostCSS (bundled with Next.js) and `ws` through version overrides. Remaining advisories are in Prisma's command-line tooling (not used while serving requests) and in zod 3 (mitigated by the body limit; the fix needs zod 4).
- The per-account sign-in lockout (8 attempts per 15 minutes) now counts only wrong passwords and resets after a successful sign-in, so signing in on several devices can't lock you out; password guessing is throttled exactly as before.

### Database
- Migration `0005_playlist_folders_history`: playlists get an optional `folder`, and a new `PlaylistRevision` table keeps their version history. Additive only (no existing data is changed); applied automatically when the server starts.

## 1.1.1 — 2026-12-01

### Changed
- **The YouTube player no longer covers the page.** On large screens it gets its own column next to the page, with the queue, lyrics and track details below it; on phones it sits in a strip above the player bar. Now Playing still shows the video in place of the cover art.
- Song lists adapt to the width of the page area instead of the screen, so they stay readable when the player column is open.
- New one-off cleanup for browser-test leftovers on a live instance: `prod:remove-test-data`, or `OPENFY_REMOVE_TEST_DATA` at boot on the embedded database.

## 1.1.0 — 2026-12-01

### New
- **YouTube Music is the main source**: top songs in your country lead the home page and the world catalog, search shows YouTube Music songs first, and YouTube channels have artist pages you can follow.
- Videos are shown as **songs**: clean titles and artists ("Artist - Song (Official Video)" → "Song" by "Artist"), square artwork, durations and play counts.
- **OpenFy's own player for YouTube**: on Now Playing the official YouTube player takes the place of the cover art; elsewhere it's a mini player with OpenFy controls (previous, play/pause, next, progress, expand). Full screen keeps it visible.
- **Listening Rooms and Battles work with the world catalog**: queue or battle any YouTube Music, Audius or OpenFy song, picked from one search box.
- When a YouTube queue ends, OpenFy keeps playing your country's top songs.

### Changed
- YouTube searches are budgeted per day (`YOUTUBE_SEARCHES_PER_DAY`) and cached for 6 hours, and now work without signing in.

### Database
- Migration `0004_world_battles`: battle sides reference an OpenFy track or a world-catalog song.

## 1.0.0 — 2026-12-01

The first official release. [openfy.fly.dev](https://openfy.fly.dev) now runs as a production instance: the synthetic demo catalog and demo accounts are gone, and the world catalog is the main source of music.

### New
- **World catalog in playlists**: add Audius tracks and YouTube videos to your playlists, mixed with OpenFy tracks, in any order. Duplicating a playlist keeps every entry.
- **Follow artists** from the world catalog and get their new tracks on your home page and in the world catalog.
- **World radio**: endless stations from any Audius track, artist or genre. When an Audius queue ends, similar tracks keep playing.
- **Stats and Wrapped** now count world-catalog listens (Audius and YouTube), including top tracks, artists and genres.
- **Sleep timer**: pause after 15, 30, 45, 60 or 90 minutes, or at the end of the current track.
- Track menus for world tracks: play next, add to queue, add to playlist, start radio, go to artist, open on the provider.
- Production tooling: `prod:init` (taxonomy and first administrator from `ADMIN_*` secrets) and `prod:remove-demo` (dry run by default, `--confirm` to delete).

### Design
- New home page: a spotlight banner for the #1 track worldwide, trending lists, popular playlists, artists to know and rising artists.
- Explore and Radio lead with 30 world-catalog genres and stations; OpenFy catalog sections appear when the instance has uploads.
- Animated sidebar and mobile-tab indicators, sections that rise into view while scrolling, and smoother hover effects on lists and cards.

### Changed
- Premium: without a payment provider, paid plans show as "coming soon" and every feature is free (previously a demo switch).
- Data export includes world-catalog listens and followed artists.
- The footer links to the source code, as the AGPL asks.

### Database
- Migration `0003_world_catalog`: `WorldTrack`, `WorldPlay` and `WorldFollow` tables; playlist entries reference either an OpenFy track or a world track.

## 0.1.0

Initial public version: OpenFy catalog with a synthetic CC0 demo catalog, audio engine, discovery, social features, admin, plugins, local files, YouTube and SoundCloud links, and the world catalog.
