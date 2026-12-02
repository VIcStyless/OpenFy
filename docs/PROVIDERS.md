# Music providers

OpenFy plays music from several sources. Each one has its own playback method, authentication and
rules, declared in one place — `packages/shared/src/providers.ts` — and read by the player, search,
library and settings instead of hard-coded per-source behaviour. `GET /api/v1/providers` returns the
registry plus what this server has configured.

## The registry

Every provider declares:

| Field | Meaning |
|---|---|
| `playback` | `engine`: OpenFy's own audio engine (Web Audio — EQ, crossfade, gapless, visualizer). `embed`: the provider's official embedded player, driven through its JavaScript API (OpenFy plays, pauses, seeks and sets the volume, never touches the audio). |
| `auth.server` | What the server needs to offer the provider's catalog: `none`, `api-key`, `oauth-client-credentials`. |
| `auth.listener` | What a listener needs for personal features: `none`, `openfy-account`, `oauth-pkce`. |
| `capabilities` | search, charts, genres, artists, albums, playlists, radio, lyrics, waveform, save (to the OpenFy library), playlistEntries (in OpenFy playlists). |
| `rules.mixWithOtherSources` | May share a play queue with other sources. |
| `rules.audioProcessing` | OpenFy may crossfade, preload or process the audio. |
| `rules.offline` | May be kept on the device. |
| `rules.serverCache` | How long OpenFy's server may keep the provider's data: `persistent`, `session`, `never`. |
| `rules.attribution` | What OpenFy shows wherever the provider's data appears. |
| `rules.minPlayerSize` | Minimum visible size of the embedded player. |

| Source | Playback | Server needs | Mixes with others | Audio processing | Server cache |
|---|---|---|---|---|---|
| OpenFy catalog (`catalog`) | engine | — | yes | yes | persistent |
| Your files (`local`) | engine | — | yes | yes | never (files never leave the device) |
| YouTube Music (`youtube`) | embed (YouTube's player, ≥ 200 × 200, visible) | `YOUTUBE_API_KEY` for charts/search | yes | no | persistent |
| Audius (`audius`) | engine | — | yes | yes | session (see the open item in TRANSFORMATION.md §7) |
| SoundCloud (`soundcloud`) | embed (SoundCloud's widget) | `SOUNDCLOUD_CLIENT_ID` + `SOUNDCLOUD_CLIENT_SECRET` for search | **no** | no | session |

Queue isolation is enforced in the player store (`sessionFor`, `canJoinQueue`): starting a song
keeps only the songs of the list that may play with it; adding songs that can't join the current
queue is refused with an explanation.

## SoundCloud

OpenFy uses only SoundCloud's official, documented resources:
the [API guide](https://developers.soundcloud.com/docs/api/guide), the public API
([explorer](https://developers.soundcloud.com/docs/api/explorer/open-api)), the
[Widget API](https://developers.soundcloud.com/docs/api/html5-widget) and
[oEmbed](https://developers.soundcloud.com/docs/oembed). It follows the
[API Terms of Use](https://developers.soundcloud.com/docs/api/terms-of-use) and the
[attribution guidelines](https://developers.soundcloud.com/docs/api/buttons-logos).

### What works without credentials

- Pasting a SoundCloud track link (YouTube & SoundCloud page): metadata via oEmbed, playback in
  SoundCloud's official widget.
- A "Search on SoundCloud" link that opens SoundCloud's own search for the query.
- Everywhere search would show SoundCloud results, a clear "not set up on this server" state (with
  setup steps for admins). Nothing is faked: no invented results, no pretend playback.

### Credentials

SoundCloud requires an **Artist Pro** subscription to register API apps. Register one at
[soundcloud.com/you/apps](https://soundcloud.com/you/apps), set its redirect URI to
`https://<your server>/api/v1/soundcloud/callback`, then set `SOUNDCLOUD_CLIENT_ID` and
`SOUNDCLOUD_CLIENT_SECRET` as server secrets (see ENVIRONMENT.md). The secret is only read on the
server.

### How it works with credentials

- **App token** — OAuth client credentials against `https://secure.soundcloud.com/oauth/token`
  with HTTP Basic (the documented method; credentials are never sent in the body). The token is
  reused until it expires, refreshed with its refresh token, and kept sealed (AES-256-GCM, key
  derived from the client secret) in `CACHE_DIR`, so restarts don't use up SoundCloud's limit of
  50 new tokens per 12 hours.
- **API calls** — `Authorization: OAuth <token>`; `access=playable,preview`; linked partitioning
  with SoundCloud's own `next_href` cursors (only links SoundCloud issued for the same resource
  are followed). Endpoints used: `GET /tracks`, `/users`, `/playlists`, `/users/{urn}`,
  `/users/{urn}/tracks`, `/playlists/{urn}`, `/playlists/{urn}/tracks`, `/tracks/{urn}/related`,
  and with a listener token `/me`, `/me/likes/tracks`, `/me/playlists`, `POST /disconnect`.
- **Throttling** — at most 80 requests a minute from the server (SoundCloud's general budget is
  about 100 per app); 429 responses pause SoundCloud calls until `Retry-After` / the rate-limit
  reset.
- **Caching** — session-only, as the API terms require: identical requests within one minute share
  an in-memory answer; nothing is written to disk; nothing outlives a restart. Artwork and avatars
  load directly from SoundCloud's CDN in the browser.
- **Underground scenes** — new uploads of the last 30 days (`created_at[from]`) for a genre filter
  or keywords, ranked by plays within the page received. SoundCloud's public API has no charts
  endpoint; OpenFy doesn't use undocumented ones.
- **Playback** — only in SoundCloud's official widget, never through OpenFy's engine, never
  crossfaded, never in a queue with other sources. `preview` tracks are labelled "Preview" (the
  widget plays SoundCloud's preview); `blocked` tracks can't be played and link to SoundCloud.
- **Attribution** — every song credits its uploader (and the credited artist when different), links
  to its page on soundcloud.com, and screens with SoundCloud data show the official "Powered by
  SoundCloud" logo (unaltered, white on #121212, linking to soundcloud.com; served by SoundCloud's
  developer site).
- **Library** — SoundCloud songs can be saved to the OpenFy library (a link to the track, resolved
  through oEmbed) but not added to OpenFy playlists, which play as one mixed session.

### Connect SoundCloud (listeners)

OAuth 2.1 authorization code with PKCE (S256):

1. `GET /api/v1/soundcloud/connect` creates a verifier, its challenge and a `state`, keeps them in
   a sealed, HTTP-only, 10-minute cookie scoped to `/api/v1/soundcloud`, and redirects to
   `https://secure.soundcloud.com/authorize`.
2. SoundCloud redirects back to `/api/v1/soundcloud/callback`; OpenFy checks the state and the
   signed-in user, exchanges the code with the verifier, and stores only the tokens, sealed, in
   `ProviderConnection` (migration 0006).
3. Likes and playlists are fetched live with the listener's token; nothing else is stored.
4. Disconnect (`DELETE /api/v1/soundcloud/me`) revokes the tokens at SoundCloud
   (`POST /disconnect`) and deletes them at once. Deleting the OpenFy account deletes them too.

Rotating the client secret makes stored listener tokens unreadable; listeners simply connect again.

### Open questions

- SoundCloud's terms reserve the right to decide which apps are acceptable and list broad
  categories (for example services that aggregate content from many users into an on-demand
  service). Server operators enabling SoundCloud should register their app accurately and review
  the terms themselves.
- Songs saved from SoundCloud keep their title, uploader and thumbnail URL in the OpenFy library
  (as before this release); whether a listener's own saved bookmarks count as "caching" under the
  terms is not settled.

### Testing without credentials

`apps/web/e2e/support/soundcloud-mock.mjs` is a local stand-in for SoundCloud's API and OAuth
server, built from the documentation (it enforces HTTP Basic for client credentials, the OAuth
header, PKCE and exact redirect URIs). With it running, start the stack with:

```
SOUNDCLOUD_CLIENT_ID=test-client SOUNDCLOUD_CLIENT_SECRET=test-secret \
SOUNDCLOUD_API_URL=http://127.0.0.1:4810 SOUNDCLOUD_AUTH_URL=http://127.0.0.1:4810 pnpm dev
```

and run `pnpm --filter @openfy/web test:e2e e2e/soundcloud-api.spec.ts`. The URL overrides are
ignored in production builds.

## Adding a provider

1. Add an entry to `PROVIDERS` with honest rules (read the provider's terms first).
2. Write a server adapter in `apps/web/src/server/services/` (fetching, mapping to a DTO, caching
   and throttling as the terms allow) and its routes.
3. Map its DTO to a `PlayerTrack` (`lib/player.ts`) and, for embeds, extend `lib/embeds.ts`.
4. Add it to search, Discover or wherever its capabilities fit, with its attribution.
