// SPDX-License-Identifier: AGPL-3.0-only
import type { WorldTrackDTO } from "./world";
// Data-transfer objects returned by the public API (/api/v1). Stable contract for clients & plugins.

import type { LicenseCode, PlanId } from "./constants";
import type { RoleName } from "./rbac";

export interface ArtistRef { id: string; slug: string; name: string }
export interface AlbumRef { id: string; slug: string; title: string }

export interface TrackDTO {
  id: string;
  title: string;
  durationMs: number;
  bpm: number | null;
  camelotKey: string | null;
  musicalKey: string | null;
  energy: number | null;
  valence: number | null;
  danceability: number | null;
  acousticness: number | null;
  explicit: boolean;
  coverUrl: string;
  streamUrl: string;
  artist: ArtistRef;
  album: AlbumRef | null;
  trackNumber: number;
  genre: { slug: string; name: string } | null;
  moods: string[];
  license: LicenseCode;
  licenseHolder: string;
  licenseUrl: string | null;
  attribution: string;
  releaseDate: string;
  playCount: number;
  liked?: boolean;
  status?: "DRAFT" | "PUBLISHED" | "TAKEDOWN";
}

export interface AlbumDTO {
  id: string;
  slug: string;
  title: string;
  type: "ALBUM" | "EP" | "SINGLE" | "COMPILATION";
  releaseDate: string;
  coverUrl: string;
  label: string;
  description: string;
  artist: ArtistRef;
  trackCount: number;
  durationMs: number;
  tracks?: TrackDTO[];
  saved?: boolean;
}

export interface ArtistDTO {
  id: string;
  slug: string;
  name: string;
  bio: string;
  imageUrl: string;
  verified: boolean;
  country: string | null;
  followers: number;
  monthlyListeners: number;
  following?: boolean;
  genres: string[];
}

export interface PublicUserDTO {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  role: RoleName;
  plan: PlanId;
  createdAt: string;
  followers?: number;
  following?: number;
  isFollowing?: boolean;
  isPublic: boolean;
}

export interface MeDTO extends PublicUserDTO {
  email: string;
  settings: UserSettings;
  showActivity: boolean;
  permissions: string[];
}

export interface PlaylistDTO {
  id: string;
  title: string;
  description: string;
  isPublic: boolean;
  isCollaborative: boolean;
  isSmart: boolean;
  coverUrl: string;
  owner: { id: string; username: string; displayName: string };
  trackCount: number;
  durationMs: number;
  updatedAt: string;
  createdAt: string;
  saved?: boolean;
  canEdit?: boolean;
  smartRules?: SmartPlaylistRules | null;
  /** Folder the owner groups this playlist under. */
  folder?: string | null;
  /** OpenFy catalog entries only (kept for API compatibility). */
  tracks?: (TrackDTO & { entryId: string; addedAt: string })[];
  /** Every entry in order, OpenFy catalog and world catalog alike. */
  items?: PlaylistItemDTO[];
}

/** A song from either catalog. */
export type AnyTrackDTO = { kind: "catalog"; track: TrackDTO } | { kind: "world"; track: WorldTrackDTO };

export type PlaylistItemDTO =
  | { kind: "catalog"; entryId: string; addedAt: string; track: TrackDTO }
  | { kind: "world"; entryId: string; addedAt: string; track: WorldTrackDTO };

export interface Page<T> { items: T[]; nextCursor: string | null; total?: number }

export interface UserSettings {
  crossfadeSec: number;
  gapless: boolean;
  autoplayRadio: boolean;
  normalize: boolean;
  defaultSpeed: number;
  eqPreset: string;
  eqGains: number[];
  theme: string;
  reduceMotion: boolean;
  privateSession: boolean;
  notifyFollows: boolean;
  notifyRooms: boolean;
  visualizer: "bars" | "radial" | "wave" | "spectrum" | "particles";
  /** Custom accent color (#RRGGBB) on top of the theme, or null for the theme's own. */
  accent: string | null;
  /** Interface size: scales text and spacing (respects the browser's font size). */
  density: "compact" | "default" | "large";
  /** A theme imported by the user (used when `theme` is "custom"). */
  customTheme: ThemeDef | null;
  /** Named equalizer settings saved by the user. */
  eqProfiles: { name: string; gains: number[] }[];
  /** Include Audius (independent artists) alongside YouTube Music; null = the server's default. */
  audius: boolean | null;
  /** Playlists pinned to the top of the library and the sidebar (ids, most recent first). */
  pinnedPlaylists: string[];
  /** Genres and scenes the listener picked (YouTube genre or Discover scene slugs); they seed recommendations while there's little history. */
  favoriteGenres: string[];
}

export const THEME_TOKENS = ["bg", "surface", "card", "elevated", "line", "fg", "muted", "accent", "accent-2", "accent-fg", "danger", "success", "glow", "ink"] as const;
export type ThemeToken = (typeof THEME_TOKENS)[number];

/** A color theme (themes/*.json). `glow` and `ink` are "R G B" triplets; the rest are hex colors. */
export interface ThemeDef {
  id: string;
  name: string;
  author: string;
  scheme?: "dark" | "light";
  tokens: Partial<Record<ThemeToken, string>> & Pick<Record<ThemeToken, string>, "bg" | "surface" | "card" | "elevated" | "fg" | "muted" | "accent" | "accent-2" | "accent-fg" | "glow">;
}

export const DEFAULT_SETTINGS: UserSettings = {
  crossfadeSec: 0,
  gapless: true,
  autoplayRadio: true,
  normalize: false,
  defaultSpeed: 1,
  eqPreset: "flat",
  eqGains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  theme: "midnight",
  reduceMotion: false,
  privateSession: false,
  notifyFollows: true,
  notifyRooms: true,
  visualizer: "bars",
  accent: null,
  density: "default",
  customTheme: null,
  eqProfiles: [],
  audius: null,
  pinnedPlaylists: [],
  favoriteGenres: [],
};

// ── Smart playlists ─────────────────────────────────────────────
export type SmartField = "genre" | "mood" | "bpm" | "energy" | "valence" | "danceability" | "durationMs" | "releaseYear" | "artist" | "liked" | "playCount" | "camelotKey";
export type SmartOp = "is" | "isNot" | "gte" | "lte" | "between" | "contains";
export interface SmartRule { field: SmartField; op: SmartOp; value: string | number | boolean | [number, number] }
export interface SmartPlaylistRules {
  match: "all" | "any";
  rules: SmartRule[];
  limit: number;
  sort: "random" | "popular" | "newest" | "bpm" | "energy";
}

// ── Rooms (realtime) ────────────────────────────────────────────
export interface RoomQueueItem {
  id: string;
  trackId: string;
  title: string;
  artistName: string;
  coverUrl: string;
  durationMs: number;
  addedBy: string;
  votes: string[]; // user ids
  addedAt: number;
}
export interface RoomMember { userId: string; username: string; displayName: string; isHost: boolean }
export interface RoomState {
  code: string;
  name: string;
  hostId: string;
  members: RoomMember[];
  queue: RoomQueueItem[];
  current: (RoomQueueItem & { startedAt: number; positionMs: number; playing: boolean }) | null;
  everyoneControls: boolean;
  chat: { id: string; userId: string; username: string; text: string; at: number }[];
}
