# OpenFy Public API (`/api/v1`)

The web app uses exactly this API, so everything the UI can do is scriptable.

## Authentication
- **Browser sessions**: httpOnly cookie set by `POST /auth/login`. Mutations must be same-origin.
- **Personal access tokens**: create in *Settings → Developer & API*, then send `Authorization: Bearer ofy_…`.

| Scope | Grants |
|---|---|
| `read` | All `GET` endpoints available to your account |
| `library:write` | Like tracks, save albums/playlists, follow artists/users |
| `playlists:write` | Create, edit, reorder and delete your playlists |
| `playback:write` | Record listens (`POST /plays`) — e.g. for scrobblers |

Tokens can never call admin endpoints, account-security endpoints (password, sessions, tokens, deletion, export), rooms or battles.

## Conventions
- JSON in/out. Errors: `{ "error": { "code": "validation|unauthorized|forbidden|not_found|conflict|rate_limited|internal", "message": "…" } }` with matching HTTP status (422 for validation).
- Pagination: `?limit=` and `?cursor=`; responses include `nextCursor` (null at the end).
- Rate limits return **429** with `Retry-After`.

## Endpoints

### Catalog (public)
| Method | Path | Notes |
|---|---|---|
| GET | `/tracks` | `genre`, `mood`, `artist`, `q`, `sort=popular\|new\|title`, paginated |
| GET | `/tracks/:id` | Track + lyrics |
| GET | `/tracks/:id/stream` | Audio with HTTP Range support |
| GET | `/albums`, `/albums/:idOrSlug` | Album with tracklist and "more by artist" |
| GET | `/artists`, `/artists/:idOrSlug` | Top tracks, discography, similar artists |
| GET | `/genres`, `/moods` | Taxonomy with counts |
| GET | `/search?q=&type=all\|tracks\|artists\|albums\|playlists\|users` | |
| GET | `/home`, `/explore` | Feed sections (personalised when signed in) |
| GET | `/art/:kind/:seed?hue=&label=` | Generated SVG artwork |
| GET | `/themes`, `/plugins`, `/plugins/:id` | Theme tokens; plugin manifests and code |
| GET | `/health` | `{ status, db, storage, dbLatencyMs }` |

### Account
| Method | Path | |
|---|---|---|
| POST | `/auth/register`, `/auth/login`, `/auth/logout` | |
| GET / PATCH / DELETE | `/me` | Profile; delete requires `{ password }` |
| PATCH | `/me/settings` | Playback, theme, privacy settings; also `audius` (true/false/null), `pinnedPlaylists` (up to 30 playlist ids) and `favoriteGenres` (up to 12 YouTube genre or Discover scene slugs; they seed For You while there's little history) |
| POST | `/me/password` | Revokes other sessions |
| GET / DELETE | `/me/sessions` | |
| GET | `/me/export` | Full data export (JSON download) |
| GET / POST · DELETE | `/tokens` · `/tokens/:id` | Personal access tokens |

### Library & playlists
| Method | Path | Scope |
|---|---|---|
| GET | `/library` | read |
| PUT / DELETE | `/tracks/:id/like`, `/albums/:id/save`, `/artists/:id/follow`, `/playlists/:id/save` | library:write |
| GET / POST | `/playlists` | playlists:write (POST) — body may include `smartRules` |
| GET / PATCH / DELETE | `/playlists/:id` | |
| POST / PATCH / DELETE | `/playlists/:id/tracks` | add `{trackIds}` · reorder `{entryId,toIndex}` · remove `?entryId=` |
| POST | `/plays` | playback:write — `{trackId, msPlayed, completed, skipped, source}` |
| GET / DELETE | `/history` | |
| GET | `/history/recent?limit=` | Session. Recently played across sources, newest first, one entry per song: `{ items: [{ kind: "catalog"\|"world", track, playedAt, msPlayed, context }] }` |
| POST / DELETE | `/playlists/:id/cover` | Owner. Upload a cover (`multipart/form-data`, field `file`: PNG/JPEG/WebP ≤ 4 MB, checked by magic bytes) · back to the generated artwork |

### Discovery
| Method | Path | |
|---|---|---|
| GET | `/recommendations/discover?limit=` | Personalised, with reasons |
| GET | `/recommendations/radio?type=track\|artist\|genre\|mood\|dna&id=&exclude=&round=` | Endless station pages |
| GET | `/recommendations/dna?tz=` | Taste profile from catalog, YouTube Music and Audius listening; `topArtists` with links |
| POST | `/recommendations/mix` | `{trackIds, curve: wave\|rise\|steady\|cooldown}` |
| GET | `/recommendations/vibe?q=[&world=0][&audius=1\|0]` | Text → ranked catalog tracks (`tracks`) and world-catalog songs (`world`) |
| GET | `/recommendations/for-you?region=[&audius=1\|0]` | Session. Personal world-catalog picks: `daily`, `fresh` (new artists), `because` shelves; each item `{ track, reason, isNewArtist }`; `coldStart` when there is no history yet |
| GET | `/stats?days=7\|30\|90\|365\|all&tz=` · `/wrapped?period=week\|month\|year` | |
| GET | `/stats/timeline?months=12&tz=` | Month by month: `minutes`, `plays`, `topArtist`, `topTrack`, `newArtists` (first played that month) and `newArtistCount` |
| GET | `/discover/:scene[?audius=1\|0]` | A Discover scene (`SCENES`: phonk, brazilian-funk, hardtekk, techno…): `youtube` (`{ tracks, limited }`, popular uploads of the last four months; `null` without `YOUTUBE_API_KEY`) and `audius` (chart or most played; `null` when Audius is off) |
| GET | `/discover/rising[?audius=1\|0]` | Artists behind Audius's underground chart (empty when Audius is off) |

### Playlist tools
| Method | Path | Notes |
|---|---|---|
| GET | `/playlists/:id/export?format=m3u\|xspf\|csv\|json` | Download (anyone who can see the playlist). CSV cells are protected against formula injection. |
| POST | `/playlists/import[?audius=1\|0]` | `{ content, title? }` — OpenFy JSON, M3U/M3U8, CSV (header row) or text lines. Returns `{ playlist, added, total, unmatched[] }`. 10/h. |
| GET | `/playlists/:id/revisions` | Version history (editors). |
| POST | `/playlists/:id/revisions/:revisionId` | Restore a version (owner). |
| PATCH | `/playlists/:id` | Also accepts `folder` (string, or null to remove). |

### Lyrics
| Method | Path | Notes |
|---|---|---|
| GET | `/lyrics?trackId=` | Lyrics for an OpenFy track: the artist's own lyrics, else a lookup. |
| GET | `/lyrics?title=&artist=[&album=][&duration=]` | Lookup for any song (world catalog, YouTube, local files). Returns `{ lyrics: { source, synced: [{ timeMs, text }] \| null, plain, instrumental, durationSec } \| null, lookup }`. `503` when the lyrics service can't be reached. Rate limited (240/h). |

Lyrics transcription has no API: it runs in the listener's browser (Whisper through transformers.js) for local files and OpenFy uploads, and the result stays on that device.

### Assistant (optional)
Needs `ANTHROPIC_API_KEY` on the server. OpenFy doesn't store conversations: the browser sends the visible conversation each time.

| Method | Path | Notes |
|---|---|---|
| GET | `/assistant` | `{ enabled, perUserPerDay, userLeft?, totalLeft? }` |
| POST | `/assistant` | Session. `{ messages: [{ role: "user"\|"assistant", text }], context: { nowPlaying?, page?, region?, audius? } }` → newline-delimited JSON stream of events: `text` (`delta`), `tool` (`name`, `label`), `action` (`play` / `player` / `navigate`, run by the browser), `memory` (notes the browser sends back next time), `done` (`remaining`), `error`. `501` when not configured, `429` when the daily limit is reached. Tools act only on the signed-in listener's data (their taste, playlists and player). |

### Diagnostics
| Method | Path | |
|---|---|---|
| POST | `/client-errors` | `{ message, stack?, path, kind: "boundary"\|"error"\|"rejection", digest? }` → 204. Browser errors for the admin error log; the path's query string is dropped; same-origin only; 20/h per visitor |

### Providers
| Method | Path | |
|---|---|---|
| GET | `/providers` | Every source with its capabilities and rules (see PROVIDERS.md) plus `available`, `configured` and `note` for this server; `soundcloud: { search, connect, connected }` |

### SoundCloud (official API)
Needs `SOUNDCLOUD_CLIENT_ID` and `SOUNDCLOUD_CLIENT_SECRET`; otherwise these answer `501 not_configured`. Session-only caching, throttled below SoundCloud's limits; songs play in SoundCloud's widget, in SoundCloud-only queues.

| Method | Path | |
|---|---|---|
| GET | `/soundcloud/search?q=&type=tracks\|users\|playlists[&genre=][&tag=][&cursor=]` | Sign-in. Tracks: `{ tracks, cursor }` (pass `cursor` for the next page); users: `{ users }`; playlists: `{ playlists }`. 120/h |
| GET | `/soundcloud/scene/:slug` | Sign-in. Popular uploads of the last 30 days for a Discover scene, by plays: `{ name, tracks }` |
| GET | `/soundcloud/users/:urn[?cursor=]` · `/soundcloud/playlists/:urn` · `/soundcloud/tracks/:urn/related` | Sign-in. Creator with tracks · playlist with tracks · related tracks |
| GET | `/soundcloud/connect` | Session. Starts "Connect SoundCloud" (OAuth 2.1 + PKCE); redirects to SoundCloud |
| GET | `/soundcloud/callback` | SoundCloud's redirect back; stores the sealed tokens and returns to `/soundcloud?connect=ok` (or an error message) |
| GET / DELETE | `/soundcloud/me` | Session. The connected account's `profile`, `likes`, `playlists` (live) · disconnect (revokes at SoundCloud, deletes the tokens) |

Track objects: `{ provider: "soundcloud", urn, id (widget URL), title, artist, uploader: { urn, username, avatarUrl, url }, artworkUrl, durationMs, genre, tags, plays, likes, reposts, bpm, createdAt, url (soundcloud.com page), access: "playable"\|"preview"\|"blocked" }`.

### YouTube & SoundCloud links
Metadata only (oEmbed / YouTube Data API); playback happens in the providers' official embedded players.

| Method | Path | |
|---|---|---|
| GET | `/external` | `{providers, youtube, youtubeSearch, youtubeSearchesLeft, audius}` — what this server supports; `audius` is `optional`, `on`, `off` or `only` (no YouTube key) |
| POST | `/external/resolve` | `{url}` → `{item}` for a single YouTube / YouTube Music / SoundCloud / Audius track (anonymous allowed, rate-limited) |
| GET | `/external/search?q=` | YouTube search; requires sign-in and `YOUTUBE_API_KEY` on the server (501 otherwise) |
| GET / POST | `/me/external` | List saved items · save `{url}` (re-resolved server-side) — library:write |
| DELETE | `/me/external/:id` | library:write |
| GET | `/world/home?region=XX[&audius=1\|0]` | World catalog home: `youtubeChart` (the region's most popular music; `null` without `YOUTUBE_API_KEY`), `charts` (a few other countries), and — when Audius is on — Audius `trending`, `underground`, `playlists`, `artists`. `audius` says which. Public |
| GET | `/world/search?q=[&youtube=0][&audius=1\|0]` | `youtube` (YouTube Music songs; new searches are budgeted per day and per person), Audius `tracks`, `artists`, `playlists` when Audius is on, and `youtubeAvailable` |
| GET | `/world/track/:provider/:id` | One song (`audius` or `youtube`), verified with the provider |
| GET | `/world/youtube/:channelId` | A YouTube channel as an artist: `artist`, `popular`, `latest` (music uploads) |
| GET | `/world/radio?type=track\|artist\|genre\|youtube\|ytsong\|ytartist\|ytgenre&id=&round=&exclude=[&region=]` | World radio. Audius: `track`, `artist`, `genre`. YouTube Music: `ytsong` (video id), `ytartist` (channel id) and `ytgenre` (genre slug) mix the artist's songs, the genre's popular songs and the `region` chart; `youtube` takes a region code and plays its top songs |
| GET, PUT, DELETE | `/world/follows`, `/world/follows/:artistId?provider=audius\|youtube` | Followed world artists (sign-in) |
| GET | `/world/new[?audius=1\|0]` | Latest songs from followed artists (sign-in) |
| POST | `/world/plays` | `{provider, id, msPlayed, completed, skipped, source}` — records a world listen for stats |
| GET | `/world/genre/:slug?source=youtube` | YouTube Music genre page (`YOUTUBE_GENRES`): the most-viewed music of the last four months for the genre; `limited` when today's searches are used up and it isn't cached |
| GET | `/world/genre/:slug?time=week\|month\|allTime` | Audius chart for a genre (`all` = overall) |
| GET | `/world/artist/:id` | Audius artist with `popular`, `latest`, `albums`, `playlists` |
| GET | `/world/playlist/:id` | Audius playlist or album with its streamable tracks |

### Social
`GET /users`, `GET /users/:username`, `PUT|DELETE /users/:username/follow`, `GET /feed`, `GET|POST /rooms`, `GET|DELETE /rooms/:code`, `POST /rooms/:code/token`, `GET|POST /battles` (each side is an OpenFy track id or `audius:<id>` / `youtube:<id>`; responses carry `a`/`b` as `{kind: "catalog"|"world", track}`), `POST /battles/:id/vote`, `GET|POST /notifications`, `POST /reports`, `GET|POST /subscription`.

### Admin (session only, RBAC-protected)
`GET /admin/overview`, `GET /admin/users`, `PATCH /admin/users/:id`, `GET|POST /admin/tracks` (multipart upload: `file` + `meta` JSON), `PATCH|DELETE /admin/tracks/:id`, `GET|POST /admin/artists`, `PATCH /admin/artists/:id`, `GET|POST /admin/albums`, `PATCH /admin/albums/:id`, `POST /admin/albums/:id/cover`, `GET /admin/uploads`, `PATCH /admin/uploads/:id`, `GET /admin/reports`, `PATCH /admin/reports/:id`, `GET /admin/logs`, `GET /admin/storage`.

## Realtime (Rooms)
1. `POST /api/v1/rooms/:code/token` → `{ token, url }` (valid 2 h).
2. Connect with Socket.IO: `io(url, { auth: { token } })`.
3. Receive `room:state` (full state + `serverTime`), `room:error` (`fatal: true` when the host removed you) and `room:reaction` (`{ id, userId, username, emoji, at }`, not stored).
4. Emit `queue:add {trackId}`, `queue:vote {itemId}`, `queue:remove {itemId}`, `playback:play|pause|skip`, `playback:seek {positionMs}`, `room:settings {everyoneControls}`, `chat:send {text}`, `chat:delete {messageId}` (own messages; host: any), `reaction:send {emoji}` (one of `ROOM_REACTIONS`), `room:host {userId}` and `member:kick {userId}` (host only; removed members can't rejoin while the room exists), `time:ping` (ack → server time).

## Example
```bash
curl -H "Authorization: Bearer $OPENFY_TOKEN" "http://localhost:3000/api/v1/recommendations/radio?type=genre&id=lofi"
```
