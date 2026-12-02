// SPDX-License-Identifier: AGPL-3.0-only
// Input validation (zod). Every API mutation validates its body with one of these.

import { z } from "zod";
import { LICENSE_CODES } from "./constants";

const username = z
  .string()
  .trim()
  .min(3)
  .max(24)
  .regex(/^[a-z0-9_]+$/i, "Only letters, numbers and underscores");

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  username,
  displayName: z.string().trim().min(1).max(48),
  password: z.string().min(10, "Use at least 10 characters").max(200),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10).max(200),
});

export const profileSchema = z.object({
  displayName: z.string().trim().min(1).max(48).optional(),
  bio: z.string().trim().max(280).optional(),
  avatarHue: z.number().int().min(0).max(359).optional(),
  isPublic: z.boolean().optional(),
  showActivity: z.boolean().optional(),
});

const themeColor = z.string().regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/, "Colors must be #RRGGBB or #RRGGBBAA");
const themeTriplet = z.string().regex(/^\d{1,3} \d{1,3} \d{1,3}$/, "glow and ink are \"R G B\" triplets");

/** A theme file (themes/*.json, or imported by a user). */
export const themeSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,32}$/),
  name: z.string().trim().min(1).max(60),
  author: z.string().max(80).default(""),
  scheme: z.enum(["dark", "light"]).optional(),
  tokens: z.object({
    bg: themeColor, surface: themeColor, card: themeColor, elevated: themeColor, fg: themeColor, muted: themeColor,
    accent: themeColor, "accent-2": themeColor, "accent-fg": themeColor, glow: themeTriplet,
    line: themeColor.optional(), danger: themeColor.optional(), success: themeColor.optional(), ink: themeTriplet.optional(),
  }).strict(),
});

export const settingsSchema = z
  .object({
    crossfadeSec: z.number().min(0).max(12),
    gapless: z.boolean(),
    autoplayRadio: z.boolean(),
    normalize: z.boolean(),
    defaultSpeed: z.number().min(0.5).max(2),
    eqPreset: z.string().max(32),
    eqGains: z.array(z.number().min(-12).max(12)).length(10),
    theme: z.string().max(32).regex(/^[a-z0-9-]+$/),
    reduceMotion: z.boolean(),
    privateSession: z.boolean(),
    notifyFollows: z.boolean(),
    notifyRooms: z.boolean(),
    visualizer: z.enum(["bars", "radial", "wave", "spectrum", "particles"]),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(),
    density: z.enum(["compact", "default", "large"]),
    customTheme: themeSchema.nullable(),
    eqProfiles: z.array(z.object({ name: z.string().trim().min(1).max(40), gains: z.array(z.number().min(-12).max(12)).length(10) })).max(12),
    audius: z.boolean().nullable(),
    pinnedPlaylists: z.array(z.string().min(1).max(40)).max(30),
    favoriteGenres: z.array(z.string().regex(/^[a-z0-9-]{1,40}$/)).max(12),
  })
  .partial();

export const smartRuleSchema = z.object({
  field: z.enum(["genre", "mood", "bpm", "energy", "valence", "danceability", "durationMs", "releaseYear", "artist", "liked", "playCount", "camelotKey"]),
  op: z.enum(["is", "isNot", "gte", "lte", "between", "contains"]),
  value: z.union([z.string().max(100), z.number(), z.boolean(), z.tuple([z.number(), z.number()])]),
});

export const smartRulesSchema = z.object({
  match: z.enum(["all", "any"]),
  rules: z.array(smartRuleSchema).min(1).max(12),
  limit: z.number().int().min(1).max(500).default(50),
  sort: z.enum(["random", "popular", "newest", "bpm", "energy"]).default("popular"),
});

export const playlistCreateSchema = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).default(""),
  isPublic: z.boolean().default(true),
  isCollaborative: z.boolean().default(false),
  trackIds: z.array(z.string().max(40)).max(500).default([]),
  /** Copy every entry (OpenFy and world catalog) of a playlist the user can see. */
  copyFrom: z.string().max(40).optional(),
  folder: z.string().trim().max(60).nullable().optional(),
  smartRules: smartRulesSchema.nullable().optional(),
});

export const playlistUpdateSchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  isPublic: z.boolean().optional(),
  isCollaborative: z.boolean().optional(),
  smartRules: smartRulesSchema.nullable().optional(),
  /** Folder to group the playlist under; null or "" removes it from its folder. */
  folder: z.string().trim().max(60).nullable().optional().transform((v) => (v === "" ? null : v)),
});

/** Import a playlist from an OpenFy JSON export, M3U, CSV or plain text (one song per line). */
export const playlistImportSchema = z.object({
  title: z.string().trim().max(100).optional(),
  content: z.string().min(1).max(300_000),
});

export const worldRefSchema = z.object({ provider: z.enum(["audius", "youtube"]), id: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/) });
export const playlistAddTracksSchema = z
  .object({ trackIds: z.array(z.string().max(40)).max(200).default([]), world: z.array(worldRefSchema).max(50).default([]) })
  .refine((v) => v.trackIds.length + v.world.length > 0, "Add at least one track");
export const worldPlaySchema = worldRefSchema.extend({
  msPlayed: z.number().int().min(0).max(6 * 3600_000),
  completed: z.boolean().default(false),
  skipped: z.boolean().default(false),
  source: z.string().max(32).default("unknown"),
});
export const playlistReorderSchema = z.object({ entryId: z.string().max(40), toIndex: z.number().int().min(0) });

export const playEventSchema = z.object({
  trackId: z.string().max(40),
  msPlayed: z.number().int().min(0).max(6 * 3600 * 1000),
  completed: z.boolean().default(false),
  skipped: z.boolean().default(false),
  source: z.string().max(32).regex(/^[a-z0-9:_-]+$/i).default("unknown"),
});

export const reportSchema = z.object({
  targetType: z.enum(["track", "playlist", "user", "artist", "album"]),
  targetId: z.string().max(40),
  reason: z.enum(["copyright", "abuse", "spam", "explicit", "other"]),
  details: z.string().trim().max(1000).default(""),
});

export const battleCreateSchema = z.object({
  title: z.string().trim().min(3).max(80),
  /** OpenFy track id, or "audius:<id>" / "youtube:<id>" for world-catalog songs. */
  trackAId: z.string().max(48),
  trackBId: z.string().max(48),
  durationHours: z.number().int().min(1).max(24 * 14).default(72),
});

export const roomCreateSchema = z.object({
  name: z.string().trim().min(2).max(60),
  isPublic: z.boolean().default(true),
});

export const mixSchema = z.object({
  trackIds: z.array(z.string().max(40)).min(2).max(200),
  curve: z.enum(["wave", "rise", "steady", "cooldown"]).default("wave"),
});

export const apiTokenCreateSchema = z.object({
  name: z.string().trim().min(1).max(60),
  scopes: z.array(z.enum(["read", "library:write", "playlists:write", "playback:write"])).min(1),
  expiresInDays: z.number().int().min(1).max(365).nullable().default(90),
});

// Admin
export const artistUpsertSchema = z.object({
  name: z.string().trim().min(1).max(100),
  bio: z.string().trim().max(2000).default(""),
  country: z.string().trim().max(56).nullable().optional(),
  verified: z.boolean().default(false),
  hue: z.number().int().min(0).max(359).default(262),
});

export const albumUpsertSchema = z.object({
  title: z.string().trim().min(1).max(150),
  artistId: z.string().max(40),
  type: z.enum(["ALBUM", "EP", "SINGLE", "COMPILATION"]).default("ALBUM"),
  releaseDate: z.coerce.date(),
  label: z.string().trim().max(100).default("Independent"),
  description: z.string().trim().max(2000).default(""),
  hue: z.number().int().min(0).max(359).default(262),
});

export const trackMetaSchema = z.object({
  title: z.string().trim().min(1).max(200),
  artistId: z.string().max(40),
  albumId: z.string().max(40).nullable().optional(),
  trackNumber: z.coerce.number().int().min(1).max(999).default(1),
  bpm: z.coerce.number().min(20).max(300).nullable().optional(),
  musicalKey: z.string().max(16).nullable().optional(),
  energy: z.coerce.number().min(0).max(1).nullable().optional(),
  valence: z.coerce.number().min(0).max(1).nullable().optional(),
  danceability: z.coerce.number().min(0).max(1).nullable().optional(),
  genreSlug: z.string().max(40).nullable().optional(),
  moodSlugs: z.array(z.string().max(40)).max(8).default([]),
  explicit: z.coerce.boolean().default(false),
  license: z.enum(LICENSE_CODES as [string, ...string[]]),
  licenseHolder: z.string().trim().min(1).max(200),
  licenseUrl: z.string().url().max(500).nullable().optional(),
  attribution: z.string().trim().max(500).default(""),
  isrc: z.string().trim().regex(/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/i).nullable().optional(),
  releaseDate: z.coerce.date().optional(),
  lyrics: z.string().max(20000).nullable().optional(),
  /** Uploader confirms they hold or are authorized to grant the selected license. */
  rightsConfirmed: z.literal(true, { error: "You must confirm you hold the rights" }),
});

export const trackUpdateSchema = trackMetaSchema.omit({ rightsConfirmed: true }).partial().extend({
  status: z.enum(["DRAFT", "PUBLISHED", "TAKEDOWN"]).optional(),
});

export const userAdminUpdateSchema = z.object({
  role: z.enum(["USER", "ARTIST", "MODERATOR", "ADMIN"]).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
});

export const reportResolveSchema = z.object({
  status: z.enum(["RESOLVED", "DISMISSED"]),
  resolution: z.string().trim().max(500).default(""),
  takedown: z.boolean().default(false),
});
