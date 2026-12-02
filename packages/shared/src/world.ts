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

// ── YouTube videos → songs ───────────────────────────────────────
const NOISE = /(official|video|vídeo|audio|lyric|lyrics|letra|visuali[sz]er|oficial|videoclip|\bclip\b|\bmv\b|\bm\/v\b|\bhd\b|\b4k\b|\bhq\b|color coded)/i;

/**
 * Turns a music video's title and channel into a song title and artist, the way a music app
 * shows them: "Artist - Song (Official Video)" on "ArtistVEVO" → { title: "Song", artist: "Artist" }.
 */
export function cleanMusicTitle(rawTitle: string, rawChannel: string): { title: string; artist: string } {
  let channel = rawChannel.trim();
  const topic = / - Topic$/i.test(channel);
  channel = channel.replace(/ - Topic$/i, "").replace(/\s*VEVO$/i, "").replace(/\s*Official$/i, "").trim() || rawChannel.trim();
  // Bracketed noise: (Official Music Video), [Lyrics], 【MV】 …
  let title = rawTitle.replace(/\s*[(\[【「][^)\]】」]*[)\]】」]/g, (m) => (NOISE.test(m) ? "" : m));
  // Trailing "| Official Video" / "// Lyrics" segments.
  title = title.replace(/\s*(\||｜|\/\/)\s*[^|｜]*$/u, (m) => (NOISE.test(m) ? "" : m));
  title = title.replace(/\s+/g, " ").trim();
  let artist = channel;
  const PIPE = /\s+[|｜]\s+/; // a single pipe separates "Artist | Song | Album"; "||" is part of titles
  if (!topic) {
    const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(title);
    if (m) {
      artist = m[1]!.trim();
      title = m[2]!.trim();
    } else {
      const parts = title.split(PIPE);
      if (parts.length >= 2 && channel && parts[0]!.toLowerCase().includes(channel.toLowerCase())) {
        artist = parts[0]!.trim();
        title = parts[1]!.trim();
      }
    }
  }
  // "Song | Album": keep the song.
  const parts = title.split(PIPE);
  if (parts.length >= 2 && parts[0]!.trim()) title = parts[0]!.trim();
  title = title.replace(/^["“']|["”']$/g, "").trim();
  return { title: title || rawTitle.trim(), artist: artist || channel };
}

/** Link to an artist page in the world catalog (Audius user or YouTube channel). */
export const worldArtistHref = (t: { provider: WorldProvider | string; artistId: string | null | undefined }) =>
  !t.artistId ? null : t.provider === "youtube" ? `/world/youtube/${encodeURIComponent(t.artistId)}` : `/world/artist/${encodeURIComponent(t.artistId)}`;

// YouTube's official music topics (topicDetails.topicCategories, Wikipedia URLs) → genre. The
// most specific topic wins: a reggaeton video is usually tagged both "Latin" and "Hip hop".
const YT_TOPIC_GENRES: [string, string][] = [
  ["Music_of_Latin_America", "Latin"], ["Reggae", "Reggae"], ["Christian_music", "Devotional"], ["Classical_music", "Classical"],
  ["Jazz", "Jazz"], ["Country_music", "Country"], ["Soul_music", "R&B/Soul"], ["Rhythm_and_blues", "R&B/Soul"],
  ["Hip_hop_music", "Hip-Hop/Rap"], ["Electronic_music", "Electronic"], ["Heavy_metal_music", "Metal"], ["Rock_music", "Rock"],
  ["Music_of_Asia", "World"], ["Independent_music", "Alternative"], ["Pop_music", "Pop"],
];

/** Genre for a YouTube video from its topic categories, or null when it has none we know. */
export function youtubeTopicGenre(topicCategories: readonly string[] | null | undefined): string | null {
  const topics = new Set((topicCategories ?? []).map((u) => u.split("/").pop() ?? ""));
  return YT_TOPIC_GENRES.find(([topic]) => topics.has(topic))?.[1] ?? null;
}

// ── YouTube Music genres ────────────────────────────────────────────

/**
 * A genre page built from YouTube Music: popular recent music videos for one of YouTube's official
 * music topics (search `topicId`), or for a few words where YouTube has no topic for the genre.
 * Slugs match the Audius genre slugs where the genre exists on both.
 */
export interface YoutubeGenre { slug: string; name: string; topicId?: string; q?: string }

export const YOUTUBE_GENRES: readonly YoutubeGenre[] = [
  { slug: "pop", name: "Pop", topicId: "/m/064t9" },
  { slug: "latin", name: "Latin", topicId: "/m/0g293" },
  { slug: "reggaeton", name: "Reggaeton", q: "reggaeton" },
  { slug: "hip-hop-rap", name: "Hip-Hop/Rap", topicId: "/m/0glt670" },
  { slug: "r-and-b-soul", name: "R&B/Soul", topicId: "/m/06j6l" },
  { slug: "rock", name: "Rock", topicId: "/m/06by7" },
  { slug: "electronic", name: "Electronic", topicId: "/m/02lkt" },
  { slug: "alternative", name: "Alternative", topicId: "/m/05rwpb" },
  { slug: "k-pop-and-asia", name: "K-Pop & Asia", topicId: "/m/028sqc" },
  { slug: "reggae", name: "Reggae", topicId: "/m/06cqb" },
  { slug: "country", name: "Country", topicId: "/m/01lyv" },
  { slug: "jazz", name: "Jazz", topicId: "/m/03_d0" },
  { slug: "classical", name: "Classical", topicId: "/m/0ggq0m" },
  { slug: "christian", name: "Christian & Gospel", topicId: "/m/02mscn" },
  { slug: "metal", name: "Metal", q: "metal" },
  { slug: "lo-fi", name: "Lo-Fi", q: "lofi" },
];

export const youtubeGenreFromSlug = (slug: string) => YOUTUBE_GENRES.find((g) => g.slug === slug) ?? null;

/** "YouTube Music" or "YouTube Music and Audius", for labels that say where songs come from. */
export const sourcesLabel = (audius: boolean) => (audius ? "YouTube Music and Audius" : "YouTube Music");
