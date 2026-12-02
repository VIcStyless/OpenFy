// SPDX-License-Identifier: AGPL-3.0-only
// Music providers: what each source can do, how it plays and which rules apply to it. The player,
// search, settings and library read this registry instead of hard-coding per-source behaviour, so
// adding another authorized source means one entry here plus its server adapter.
//
// The ids are the player's `source` values: "catalog" is OpenFy's own catalog (artist uploads).

export type SourceId = "catalog" | "local" | "youtube" | "audius" | "soundcloud";

/**
 * - "engine": OpenFy's own audio engine (Web Audio) — EQ, crossfade, gapless, visualizer.
 * - "embed": the provider's official embedded player, driven through its JavaScript API. OpenFy
 *   can play, pause, seek and set the volume, but never touches the audio.
 */
export type PlaybackMethod = "engine" | "embed";

export interface ProviderInfo {
  id: SourceId;
  name: string;
  /** One line about the source, for settings and search. */
  description: string;
  /** Colour of source indicators (badges, the active-source ring). Never OpenFy's own brand. */
  color: string;
  playback: PlaybackMethod;
  auth: {
    /** What the server needs before it can offer the provider's catalog. */
    server: "none" | "api-key" | "oauth-client-credentials";
    /** What a listener needs for personal features (their own likes or playlists on the provider). */
    listener: "none" | "openfy-account" | "oauth-pkce";
  };
  capabilities: {
    search: boolean;
    charts: boolean;
    genres: boolean;
    artists: boolean;
    albums: boolean;
    playlists: boolean;
    radio: boolean;
    lyrics: boolean;
    /** OpenFy can draw the song's waveform. */
    waveform: boolean;
    /** Songs can be saved to the OpenFy library. */
    save: boolean;
    /** Songs can be added to OpenFy playlists (which play as one session). */
    playlistEntries: boolean;
  };
  rules: {
    /** May share a play queue (one listening session) with songs from other providers. */
    mixWithOtherSources: boolean;
    /** OpenFy may crossfade, preload or process the audio (EQ, normalisation, bass). */
    audioProcessing: boolean;
    /** May be kept on the device for offline playback. */
    offline: boolean;
    /** How long OpenFy's server may keep the provider's data. */
    serverCache: "persistent" | "session" | "never";
    /** Attribution shown wherever the provider's data appears (null: none required). */
    attribution: string | null;
    /** Minimum visible size of the embedded player, in CSS pixels. */
    minPlayerSize?: number;
  };
  /** The provider's developer terms. */
  termsUrl: string | null;
}

export const PROVIDERS: Record<SourceId, ProviderInfo> = {
  catalog: {
    id: "catalog",
    name: "OpenFy",
    description: "Music uploaded to this OpenFy server by its artists.",
    color: "#a78bfa",
    playback: "engine",
    auth: { server: "none", listener: "openfy-account" },
    capabilities: { search: true, charts: true, genres: true, artists: true, albums: true, playlists: true, radio: true, lyrics: true, waveform: false, save: true, playlistEntries: true },
    rules: { mixWithOtherSources: true, audioProcessing: true, offline: false, serverCache: "persistent", attribution: null },
    termsUrl: null,
  },
  local: {
    id: "local",
    name: "Your files",
    description: "Audio files on this device. They never leave it.",
    color: "#22d3ee",
    playback: "engine",
    auth: { server: "none", listener: "none" },
    capabilities: { search: true, charts: false, genres: false, artists: true, albums: true, playlists: true, radio: false, lyrics: true, waveform: true, save: false, playlistEntries: false },
    rules: { mixWithOtherSources: true, audioProcessing: true, offline: true, serverCache: "never", attribution: null },
    termsUrl: null,
  },
  youtube: {
    id: "youtube",
    name: "YouTube Music",
    description: "Charts, search and genres through the YouTube Data API; videos play in YouTube's player.",
    color: "#ff4e45",
    playback: "embed",
    auth: { server: "api-key", listener: "none" },
    capabilities: { search: true, charts: true, genres: true, artists: true, albums: false, playlists: false, radio: true, lyrics: true, waveform: false, save: true, playlistEntries: true },
    rules: { mixWithOtherSources: true, audioProcessing: false, offline: false, serverCache: "persistent", attribution: "Played in YouTube's own player, which stays visible.", minPlayerSize: 200 },
    termsUrl: "https://developers.google.com/youtube/terms/api-services-terms-of-service",
  },
  audius: {
    id: "audius",
    name: "Audius",
    description: "An open network of independent artists whose API lets apps stream full tracks.",
    color: "#cc0fe0",
    playback: "engine",
    auth: { server: "none", listener: "none" },
    capabilities: { search: true, charts: true, genres: true, artists: true, albums: true, playlists: true, radio: true, lyrics: true, waveform: false, save: true, playlistEntries: true },
    rules: { mixWithOtherSources: true, audioProcessing: true, offline: false, serverCache: "session", attribution: "Artist names link to their Audius profiles." },
    termsUrl: "https://audius.org/en/legal/api-terms",
  },
  soundcloud: {
    id: "soundcloud",
    name: "SoundCloud",
    description: "Independent and underground music, searched through SoundCloud's official API and played in its official player.",
    color: "#ff5500",
    playback: "embed",
    auth: { server: "oauth-client-credentials", listener: "oauth-pkce" },
    capabilities: { search: true, charts: false, genres: true, artists: true, albums: false, playlists: true, radio: true, lyrics: false, waveform: false, save: true, playlistEntries: false },
    rules: {
      // SoundCloud's API terms rule out playback that streams its content together with other
      // services' content, and allow only session-based caching.
      mixWithOtherSources: false,
      audioProcessing: false,
      offline: false,
      serverCache: "session",
      attribution: "Credits the uploader, shows “Powered by SoundCloud” and links every song to its SoundCloud page.",
    },
    termsUrl: "https://developers.soundcloud.com/docs/api/terms-of-use",
  },
};

export const SOURCE_IDS = Object.keys(PROVIDERS) as SourceId[];

export const isSourceId = (v: unknown): v is SourceId => typeof v === "string" && v in PROVIDERS;

/** Whether songs from these two sources may play in the same queue. */
export function canShareQueue(a: SourceId, b: SourceId): boolean {
  if (a === b) return true;
  return PROVIDERS[a].rules.mixWithOtherSources && PROVIDERS[b].rules.mixWithOtherSources;
}

/**
 * Keeps the songs that may play in one session with `list[start]` (order preserved) and returns
 * where that song ended up. Used when a list mixes sources that may not share a queue.
 */
export function sessionFor<T extends { source: SourceId }>(list: T[], start: number): { items: T[]; index: number; left: number } {
  const first = list[Math.max(0, Math.min(start, list.length - 1))];
  if (!first) return { items: [], index: 0, left: 0 };
  const items: T[] = [];
  let index = 0;
  list.forEach((t, i) => {
    if (i === start) index = items.length;
    if (canShareQueue(first.source, t.source)) items.push(t);
  });
  return { items, index, left: list.length - items.length };
}

/** Whether new songs may join a queue whose songs come from `queueSources`. */
export function canJoinQueue(queueSources: Iterable<SourceId>, incoming: SourceId[]): boolean {
  const all = [...queueSources, ...incoming];
  return all.every((a) => all.every((b) => canShareQueue(a, b)));
}
