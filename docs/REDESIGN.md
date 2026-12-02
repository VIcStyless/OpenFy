# Redesign — "next-generation music platform" (round 3)

Working branch: `next/redesign` (from `main` at v1.3.0), released as **v1.4.0** on 2026-12-02. This is the checkpoint log: the audit,
what was built, how it was verified and what remains. Inspiration came from Spotify (navigation,
library, artwork), SoundCloud (underground discovery, creators, waveforms, orange for SoundCloud
content) and multi-source players, without copying their logos, layouts or assets: OpenFy keeps its
own violet identity, mark and design language.

## 1. Audit (before changes)

Baseline: v1.3.0 — 65 unit tests passing, production build passing, end-to-end suite 25/31 (the six
failures were all Audius playback: Audius's content node answered `503 "database not healthy"` to
every stream, verified directly and in the test traces).

Already in place: a Web Audio engine (crossfade, gapless, EQ, normalisation), shuffle/repeat,
drag-and-drop queue, keyboard shortcuts, Media Session, Now Playing with visualizer and synced
lyrics, local files (IndexedDB, tags, art, folders, duplicates, local playlists), playlists
(folders, version history, smart playlists, collaborative, M3U/XSPF/CSV/JSON export and import),
Listening Rooms (realtime sync, voting queue, chat), DNA/Daily Mix/Vibe/Radio, stats and Wrapped,
themes, PWA, an optional Claude assistant, YouTube Music charts/genres/search/radio, Audius.

Gaps found:
- **No provider abstraction**: per-source behaviour was spread across the player and pages.
- **SoundCloud** only as pasted links (oEmbed + widget), in the same queue as everything else —
  which SoundCloud's API terms rule out ("aggregates and streams User Content with content from
  other services").
- **Search** had OpenFy-catalog tabs only; world results only on "All"; no local files, no
  SoundCloud, no filters or sorting.
- **Home** lacked continue listening, recently played for world plays (most listening on a server
  without uploads), recent activity, genre doors, underground/SoundCloud discovery.
- **Underground scenes** (phonk, Brazilian funk, hardtekk…) had no home.
- **Player**: no favourite or add-to-playlist for non-catalog songs, no related music, radio only
  for catalog songs on Now Playing, no waveforms.
- **Playlists**: no custom covers, pins, search or recommendations; "Add songs" searched only the
  (empty in production) catalog.
- **Local files**: no recently added view, no file details, no way to add lyrics.
- No custom display edits, no room QR invites, no monthly timeline or shareable recap.
- No linter is configured (TypeScript strict mode is the static check; it passes).

## 2. What was built

| Area | Result |
|---|---|
| Provider architecture | `PROVIDERS` registry (playback, auth, capabilities, rules); queue isolation (`sessionFor`, `canJoinQueue`); `GET /api/v1/providers`. |
| SoundCloud | Official API: client credentials (Basic), session-only cache, throttling, search/creators/playlists/scenes/related, Connect with OAuth 2.1 + PKCE (sealed tokens, migration 0006), disconnect; widget-only playback in SoundCloud-only sessions; attribution with the official logo; honest unconfigured state. |
| Search | Tabs All/Songs/Artists/Albums/Playlists/Local files/SoundCloud/People; cross-source ranking (`rankResults`, unit-tested); filters, sorting, suggestions, recent artists. |
| Discover | 16 scenes × YouTube Music / Audius / SoundCloud; rising artists. |
| Home | Continue listening, Recently played (new `/history/recent`), Explore by genre, Underground and SoundCloud discoveries, Featured creators/albums, recent activity, Start here. |
| Player | Favourite and add to playlist per provider rules; Related tab; radio for all sources; local waveforms. |
| Playlists | Custom covers (migration 0007), pins, find/sort, find within, recommendations, world search in "Add songs". |
| Local files | Recently added, file info, imported `.lrc`/text lyrics. |
| Custom mods | Device-only title/artist/cover with an "edited" mark showing the original. |
| Rooms | QR/code/link invitations with system share. |
| Statistics | Monthly timeline, recently discovered artists, Wrapped recap card. |
| AI DJ | Themed sessions and genre suggestions from the local engine. |
| Identity | Deeper Midnight theme, Discover/SoundCloud navigation, library chips, phone tab bar. |

Documentation: PROVIDERS.md (new), API.md, ENVIRONMENT.md, README, CHANGELOG.

## 3. Verification (2026-12-02)

- **CI checks** (frozen install, Prisma generate, `tsc --noEmit`, unit tests, production build): all
  pass. Unit tests: 98 (was 65) — new: provider rules and queue isolation, SoundCloud mapping and
  attribution, PKCE against RFC 7636's example and token sealing, cross-source search ranking.
- **End-to-end** (Chromium, local stack): 41 tests. One full run: 34 passed, 1 skipped (the
  configured-SoundCloud test, which needs the stand-in), 6 failed — all six on Audius playback while
  Audius's content node returned `503 "database not healthy"` (checked in each trace). After Audius
  recovered (20:54), the same six passed (6/6). New `redesign.spec.ts`: 9/9.
- **SoundCloud with credentials**: `soundcloud-api.spec.ts` passed against the stand-in — Basic
  auth for client credentials, documented search parameters and cursor pagination, attribution,
  real playback of a public track in SoundCloud's widget, scenes with `created_at[from]`, Connect
  with PKCE (challenge verified), live likes with the listener's token, Disconnect.
- **Production (v1.3.0)**: after Audius recovered, its Audius tests passed 3/3 on
  openfy.fly.dev, with the admin account's settings and saved songs restored exactly.
- **Responsive**: home, search, Discover, SoundCloud, playlists and statistics at 390 px wide —
  no horizontal overflow; screenshots checked by hand at 1440 px and 390 px.
- **Console**: no page errors in the screenshot runs; the only failed requests were third-party
  artwork during the Audius outage (and the stand-in's fake artwork URLs).
- Not run: a linter (none is configured).

## 4. Not done / limitations

- **SoundCloud against the real API**: not possible here (no Artist Pro credentials). The
  integration is verified end to end against a stand-in built from the documentation
  (`e2e/support/soundcloud-mock.mjs`, `e2e/soundcloud-api.spec.ts`), with real playback of a public
  track in SoundCloud's widget.
- **Waveforms** exist only for local files: the YouTube and Audius APIs OpenFy uses offer no waveform data, and
  SoundCloud's widget draws its own.
- **Top albums** in statistics: only OpenFy uploads have albums; world plays don't.
- **Offline** playback of streamed music isn't offered (providers' terms).
- **Custom mods** live in one browser (not synced between devices).
- **Lint**: the project has no ESLint configuration; adding one was out of scope for this round.
- The two compliance open items from round 2 (Audius server caching; SoundCloud bookmarks keeping
  titles) remain documented in TRANSFORMATION.md §7 and PROVIDERS.md.
