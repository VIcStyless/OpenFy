// SPDX-License-Identifier: AGPL-3.0-only
// Underground and independent scenes for Discover. Each scene says how to ask every source for it:
// YouTube (keyword search — one of the server's ~100 daily searches, kept two days), Audius (its
// chart for the genre when the network has one, a search otherwise) and SoundCloud (its genre
// filter when uploaders use one, keywords otherwise). Results are always the providers' own data.

export interface Scene {
  slug: string;
  name: string;
  blurb: string;
  /** Hue of the scene's gradient tile. */
  hue: number;
  youtube: string;
  audius: { genre?: string; q?: string };
  soundcloud: { genres?: string; q?: string };
  /** Longest song kept from YouTube, in minutes (DJ sets run long). */
  maxMinutes?: number;
}

export const SCENES: Scene[] = [
  { slug: "electronic", name: "Electronic", blurb: "Synth worlds, club tools and bedroom producers.", hue: 265, youtube: "electronic music", audius: { genre: "Electronic" }, soundcloud: { genres: "Electronic" } },
  { slug: "house", name: "House", blurb: "Four-to-the-floor, from deep to tech house.", hue: 200, youtube: "house music", audius: { genre: "House" }, soundcloud: { genres: "House,Deep House,Tech House" } },
  { slug: "techno", name: "Techno", blurb: "Warehouse pressure and hypnotic loops.", hue: 220, youtube: "techno", audius: { genre: "Techno" }, soundcloud: { genres: "Techno" } },
  { slug: "phonk", name: "Phonk", blurb: "Cowbells, Memphis samples and drift energy.", hue: 300, youtube: "phonk", audius: { q: "phonk" }, soundcloud: { q: "phonk" } },
  { slug: "brazilian-funk", name: "Brazilian funk", blurb: "Baile funk and funk mandelão from Brazil's streets.", hue: 140, youtube: "funk brasileiro", audius: { q: "funk brasileiro" }, soundcloud: { q: "funk brasileiro" } },
  { slug: "funk", name: "Funk", blurb: "Slap bass, horns and groove.", hue: 30, youtube: "funk music", audius: { genre: "Funk" }, soundcloud: { genres: "Funk" } },
  { slug: "trap", name: "Trap", blurb: "808s, hi-hat rolls and dark melodies.", hue: 350, youtube: "trap music", audius: { genre: "Trap" }, soundcloud: { genres: "Trap" } },
  { slug: "hip-hop", name: "Underground hip-hop", blurb: "Rappers and beatmakers outside the majors.", hue: 45, youtube: "underground hip hop", audius: { genre: "Hip-Hop/Rap" }, soundcloud: { genres: "Hip-hop & Rap" } },
  { slug: "hardtekk", name: "Hardtekk", blurb: "Fast, hard and euphoric German rave.", hue: 0, youtube: "hardtekk", audius: { q: "hardtekk" }, soundcloud: { q: "hardtekk" } },
  { slug: "reggaeton", name: "Reggaeton", blurb: "Dembow, perreo and the new Latin underground.", hue: 330, youtube: "reggaeton", audius: { q: "reggaeton" }, soundcloud: { genres: "Reggaeton" } },
  { slug: "drum-and-bass", name: "Drum & bass", blurb: "Breakbeats at 174 BPM.", hue: 170, youtube: "drum and bass", audius: { genre: "Drum & Bass" }, soundcloud: { genres: "Drum & Bass" } },
  { slug: "dubstep", name: "Dubstep", blurb: "Half-time weight and wobble.", hue: 110, youtube: "dubstep", audius: { genre: "Dubstep" }, soundcloud: { genres: "Dubstep" } },
  { slug: "experimental", name: "Experimental", blurb: "Sounds that don't fit anywhere else.", hue: 185, youtube: "experimental electronic music", audius: { genre: "Experimental" }, soundcloud: { genres: "Experimental" } },
  { slug: "remixes", name: "Remixes", blurb: "Flips, edits and bootlegs.", hue: 285, youtube: "remix", audius: { q: "remix" }, soundcloud: { q: "remix" } },
  { slug: "dj-sets", name: "DJ sets", blurb: "Long mixes and live sets.", hue: 240, youtube: "dj set", audius: { q: "dj set" }, soundcloud: { q: "dj set" }, maxMinutes: 240 },
  { slug: "lo-fi", name: "Lo-fi", blurb: "Dusty beats to study and unwind to.", hue: 25, youtube: "lofi", audius: { genre: "Lo-Fi" }, soundcloud: { q: "lofi" } },
];

export const sceneBySlug = (slug: string) => SCENES.find((s) => s.slug === slug) ?? null;
