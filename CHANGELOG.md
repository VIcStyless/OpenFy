# Changelog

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
