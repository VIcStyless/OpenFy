// SPDX-License-Identifier: AGPL-3.0-only
// The world catalog: a large browsable music database built from legitimate public APIs.
//   • Audius — an open music network whose API lets third-party apps stream full tracks.
//   • YouTube — music charts and search through the official Data API (optional key); videos
//     play in YouTube's official embedded player.
// No service is scraped and nothing is downloaded or re-hosted.

export type WorldProvider = "audius" | "youtube";

export interface WorldTrackDTO {
  provider: WorldProvider;
  /** Audius track id or YouTube video id. */
  id: string;
  title: string;
  artist: string;
  /** Audius user id (links to /world/artist/:id); null for YouTube channels. */
  artistId: string | null;
  artworkUrl: string;
  durationMs: number;
  genre: string | null;
  mood: string | null;
  bpm: number | null;
  musicalKey: string | null;
  plays: number | null;
  /** Public page on the provider. */
  url: string;
}

export interface WorldArtistDTO {
  id: string;
  handle: string;
  name: string;
  avatarUrl: string;
  coverUrl: string | null;
  bio: string | null;
  followers: number;
  trackCount: number;
  verified: boolean;
  url: string;
}

export interface WorldPlaylistDTO {
  id: string;
  name: string;
  description: string | null;
  artworkUrl: string;
  owner: { id: string; name: string };
  trackCount: number;
  isAlbum: boolean;
  plays: number | null;
  url: string;
}

/** Genres the Audius network uses for its charts (the value is the API's genre name). */
export const WORLD_GENRES = [
  "Electronic", "Hip-Hop/Rap", "Pop", "Alternative", "R&B/Soul", "Rock", "Lo-Fi", "House", "Techno", "Dubstep",
  "Drum & Bass", "Trap", "Ambient", "Experimental", "Latin", "Jazz", "Reggae", "Acoustic", "Folk", "Classical",
  "Metal", "Punk", "Funk", "Soundtrack", "World", "Country", "Blues", "Deep House", "Trance", "Future Bass",
] as const;

export const genreSlug = (g: string) => g.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const genreFromSlug = (slug: string) => WORLD_GENRES.find((g) => genreSlug(g) === slug) ?? null;

/** Audius stream endpoint (redirects to a CORS-enabled content node; supports range requests). */
export const audiusStreamUrl = (id: string) => `https://api.audius.co/v1/tracks/${encodeURIComponent(id)}/stream?app_name=OpenFy`;
