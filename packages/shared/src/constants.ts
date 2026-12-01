// SPDX-License-Identifier: AGPL-3.0-only

export const APP_NAME = "OpenFy";
/** Released version (keep in sync with the package.json files; shown in the footer and /health). */
export const APP_VERSION = "1.1.1";
export const REPO_URL = "https://github.com/VIcStyless/OpenFy";
export const TAGLINE = "Music belongs to everyone.";

/** Emoji reactions in Listening Rooms (shown briefly to everyone, never stored). */
export const ROOM_REACTIONS = ["🔥", "❤️", "👏", "😂", "😮", "🎉", "💃", "🙌"] as const;

export const GENRES = [
  { slug: "lofi", name: "Lo-Fi", hue: 28 },
  { slug: "synthwave", name: "Synthwave", hue: 300 },
  { slug: "house", name: "House", hue: 200 },
  { slug: "ambient", name: "Ambient", hue: 170 },
  { slug: "drum-and-bass", name: "Drum & Bass", hue: 10 },
  { slug: "chillhop", name: "Chillhop", hue: 45 },
  { slug: "techno", name: "Techno", hue: 240 },
  { slug: "downtempo", name: "Downtempo", hue: 140 },
] as const;

export const MOODS = [
  { slug: "focus", name: "Focus", hue: 210 },
  { slug: "chill", name: "Chill", hue: 170 },
  { slug: "energetic", name: "Energetic", hue: 12 },
  { slug: "dreamy", name: "Dreamy", hue: 285 },
  { slug: "melancholic", name: "Melancholic", hue: 230 },
  { slug: "uplifting", name: "Uplifting", hue: 50 },
  { slug: "night", name: "Late Night", hue: 260 },
  { slug: "workout", name: "Workout", hue: 0 },
] as const;

export type GenreSlug = (typeof GENRES)[number]["slug"];
export type MoodSlug = (typeof MOODS)[number]["slug"];

export const LICENSES = {
  CC0: { label: "CC0 1.0 (Public Domain Dedication)", url: "https://creativecommons.org/publicdomain/zero/1.0/", commercial: true },
  CC_BY: { label: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/", commercial: true },
  CC_BY_SA: { label: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/", commercial: true },
  CC_BY_NC: { label: "CC BY-NC 4.0", url: "https://creativecommons.org/licenses/by-nc/4.0/", commercial: false },
  CC_BY_NC_SA: { label: "CC BY-NC-SA 4.0", url: "https://creativecommons.org/licenses/by-nc-sa/4.0/", commercial: false },
  ORIGINAL_WORK: { label: "Original work — uploaded by rights holder", url: null, commercial: false },
  DIRECT_LICENSE: { label: "Direct license agreement", url: null, commercial: false },
  PUBLIC_DOMAIN: { label: "Public domain", url: null, commercial: true },
} as const;
export type LicenseCode = keyof typeof LICENSES;
export const LICENSE_CODES = Object.keys(LICENSES) as LicenseCode[];

/** Audio containers OpenFy accepts for upload, identified by magic bytes server-side. */
export const ACCEPTED_AUDIO_MIME = ["audio/mpeg", "audio/wav", "audio/flac", "audio/ogg", "audio/aac", "audio/mp4"] as const;

export const PLANS = [
  {
    id: "FREE",
    name: "Free",
    priceMonthly: 0,
    tagline: "Everything you need to listen.",
    features: ["Full catalog streaming", "Local files library", "Rooms with up to 8 listeners", "Community & Battles"],
  },
  {
    id: "PLUS",
    name: "Plus",
    priceMonthly: 4,
    tagline: "Support open music. Get extras.",
    features: ["Everything in Free", "Lossless where available", "Unlimited room size", "Supporter badge", "Early access features"],
  },
  {
    id: "FAMILY",
    name: "Family",
    priceMonthly: 7,
    tagline: "Up to 6 accounts under one roof.",
    features: ["Everything in Plus", "6 linked accounts", "Shared family mix"],
  },
  {
    id: "ARTIST_PRO",
    name: "Artist Pro",
    priceMonthly: 9,
    tagline: "For creators who publish on OpenFy.",
    features: ["Everything in Plus", "Upload & publish your music", "Listener analytics", "Verified artist badge"],
  },
] as const;
export type PlanId = (typeof PLANS)[number]["id"];

// ── Camelot wheel ────────────────────────────────────────────────
// Musical keys → Camelot codes, used for harmonic mixing.
export const CAMELOT: Record<string, string> = {
  "Ab minor": "1A", "B major": "1B",
  "Eb minor": "2A", "F# major": "2B",
  "Bb minor": "3A", "Db major": "3B",
  "F minor": "4A", "Ab major": "4B",
  "C minor": "5A", "Eb major": "5B",
  "G minor": "6A", "Bb major": "6B",
  "D minor": "7A", "F major": "7B",
  "A minor": "8A", "C major": "8B",
  "E minor": "9A", "G major": "9B",
  "B minor": "10A", "D major": "10B",
  "F# minor": "11A", "A major": "11B",
  "Db minor": "12A", "E major": "12B",
};
