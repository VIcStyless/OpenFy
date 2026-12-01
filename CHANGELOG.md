# Changelog

## Unreleased

### New
- **Synced lyrics for every song** — YouTube Music, Audius, OpenFy uploads and local files. The current line is highlighted and follows the music (smooth timing even with YouTube's player), tapping a line jumps there, scrolling by hand pauses following, and each song's timing can be nudged earlier or later. Lyrics come from the artist, from a local file's own tags (read on your device), or from the open LRCLIB database through the OpenFy server (your IP never reaches it; local files only when you opt in). Timed lyrics made for a different recording (e.g. a music video with an intro) are shown untimed unless you ask for the timing anyway. Turn lookups off with `LYRICS_PROVIDER=none`.
- **Lyrics view on Now Playing**: lyrics beside the cover art or the YouTube video on large screens, under it on phones, also in full screen.

### Changed
- Now Playing no longer opens the global side panel next to its own queue/sound/details panel.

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
