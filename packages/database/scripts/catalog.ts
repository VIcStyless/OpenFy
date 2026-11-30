// SPDX-License-Identifier: AGPL-3.0-only
// The OpenFy demo catalog. All artists are fictional and every track is synthesized by
// scripts/synth.ts — original audio dedicated to the public domain under CC0 1.0.

import type { Style } from "./synth";

export interface DemoTrack {
  title: string;
  style: Style;
  bpm: number;
  key: string; // e.g. "A" with minor flag
  minor: boolean;
  moods: string[];
  seconds: number;
  explicit?: boolean;
}
export interface DemoAlbum { title: string; type: "ALBUM" | "EP" | "SINGLE"; year: number; month: number; label: string; description: string; tracks: DemoTrack[] }
export interface DemoArtist { name: string; country: string; verified: boolean; hue: number; bio: string; albums: DemoAlbum[] }

const t = (title: string, style: Style, bpm: number, key: string, minor: boolean, moods: string[], seconds = 80): DemoTrack => ({ title, style, bpm, key, minor, moods, seconds });

export const DEMO_CATALOG: DemoArtist[] = [
  {
    name: "Neon Tidal", country: "Portugal", verified: true, hue: 305,
    bio: "Analog dreams from a seaside studio. Neon Tidal builds cinematic synthwave out of arpeggios and tape echo.",
    albums: [
      { title: "Coastline Arcade", type: "ALBUM", year: 2025, month: 6, label: "Lumen Records", description: "Night drives along an endless coast.", tracks: [
        t("Arcade Horizon", "synthwave", 100, "A", true, ["night", "energetic"], 88),
        t("Chrome Tides", "synthwave", 104, "E", true, ["night", "dreamy"], 84),
        t("Afterglow Boulevard", "synthwave", 98, "D", true, ["night", "melancholic"], 92),
        t("Pixel Sunrise", "synthwave", 108, "C", false, ["uplifting", "energetic"], 80),
      ]},
      { title: "Velvet Overdrive", type: "SINGLE", year: 2026, month: 9, label: "Lumen Records", description: "A late summer single.", tracks: [
        t("Velvet Overdrive", "synthwave", 112, "B", true, ["night", "workout"], 86),
      ]},
    ],
  },
  {
    name: "Mirela Sol", country: "Spain", verified: true, hue: 30,
    bio: "Producer from Valencia crafting dusty, warm lo-fi beats for slow mornings and long study nights.",
    albums: [
      { title: "Cuaderno de Domingo", type: "ALBUM", year: 2025, month: 2, label: "Siesta Tapes", description: "Sunday notebooks, coffee and rain on the window.", tracks: [
        t("Café con Lluvia", "lofi", 82, "F", false, ["chill", "focus"], 78),
        t("Persianas", "lofi", 78, "D", true, ["chill", "melancholic"], 82),
        t("Apuntes", "lofi", 86, "G", false, ["focus"], 76),
        t("Balcón 3B", "lofi", 80, "A", true, ["chill", "night"], 84),
      ]},
      { title: "Tarde Naranja", type: "EP", year: 2026, month: 4, label: "Siesta Tapes", description: "Golden hour on the rooftops.", tracks: [
        t("Tarde Naranja", "chillhop", 90, "Eb", false, ["uplifting", "chill"], 80),
        t("Bicicleta", "chillhop", 94, "Bb", false, ["uplifting"], 76),
      ]},
    ],
  },
  {
    name: "Kōan Drift", country: "Japan", verified: false, hue: 175,
    bio: "Slow-motion ambient for meditation, reading and staring at clouds.",
    albums: [
      { title: "Fields of Quiet", type: "ALBUM", year: 2024, month: 11, label: "Stillwater", description: "Long-form calm.", tracks: [
        t("Moss Garden", "ambient", 70, "D", false, ["dreamy", "focus"], 96),
        t("Paper Moon", "ambient", 66, "F#", true, ["dreamy", "night"], 100),
        t("Morning Fog Over Water", "ambient", 72, "A", false, ["chill", "dreamy"], 94),
      ]},
    ],
  },
  {
    name: "Blackglass Unit", country: "Germany", verified: true, hue: 235,
    bio: "Warehouse techno duo. Machines, concrete, and a single red light.",
    albums: [
      { title: "Substation", type: "EP", year: 2025, month: 10, label: "Ferro", description: "Peak-time pressure.", tracks: [
        t("Substation", "techno", 130, "F", true, ["energetic", "workout"], 84),
        t("Cold Iron", "techno", 132, "G", true, ["night", "energetic"], 82),
        t("Relay 9", "techno", 128, "C", true, ["focus", "night"], 86),
      ]},
    ],
  },
  {
    name: "Saffron Static", country: "United Kingdom", verified: true, hue: 45,
    bio: "Sunlit deep house with soulful chords and rubbery bass.",
    albums: [
      { title: "Golden Frequencies", type: "ALBUM", year: 2026, month: 1, label: "Open Floor", description: "From warm-up to sunrise.", tracks: [
        t("Golden Frequencies", "house", 122, "Bb", true, ["uplifting", "energetic"], 86),
        t("Rooftop Theory", "house", 124, "Eb", false, ["uplifting"], 84),
        t("Slow Burn Disco", "house", 120, "Ab", false, ["chill", "uplifting"], 88),
        t("Late Checkout", "house", 123, "C", true, ["night"], 82),
      ]},
    ],
  },
  {
    name: "Velvet Cartography", country: "Canada", verified: false, hue: 140,
    bio: "Downtempo maps of imaginary places, drawn with Rhodes chords and patient rhythms.",
    albums: [
      { title: "Atlas for Insomniacs", type: "ALBUM", year: 2025, month: 9, label: "Northern Lowlight", description: "Music for when the city sleeps.", tracks: [
        t("Atlas for Insomniacs", "downtempo", 92, "E", true, ["night", "melancholic"], 88),
        t("Latitude", "downtempo", 88, "G", false, ["chill", "dreamy"], 86),
        t("Inland Sea", "downtempo", 90, "B", true, ["melancholic", "focus"], 90),
      ]},
    ],
  },
  {
    name: "Rift Engine", country: "Brazil", verified: true, hue: 8,
    bio: "Liquid drum & bass with a heart of gold and a 174 BPM pulse.",
    albums: [
      { title: "Velocity Garden", type: "EP", year: 2026, month: 7, label: "Rotor", description: "Liquid rollers for running and dreaming.", tracks: [
        t("Velocity Garden", "drum-and-bass", 174, "F", true, ["energetic", "workout"], 80),
        t("Liquid Atlas", "drum-and-bass", 172, "Db", false, ["uplifting", "workout"], 82),
        t("Night Bus 174", "drum-and-bass", 174, "Bb", true, ["night", "energetic"], 78),
      ]},
    ],
  },
  {
    name: "Paper Lanterns Collective", country: "Mexico", verified: false, hue: 55,
    bio: "A rotating crew of beatmakers sharing jazzy chillhop sketches.",
    albums: [
      { title: "Lantern Sketches Vol. 1", type: "ALBUM", year: 2024, month: 5, label: "Self-released", description: "Jazzy loops recorded on borrowed gear.", tracks: [
        t("Mercado", "chillhop", 92, "D", false, ["uplifting", "chill"], 76),
        t("Jacaranda", "chillhop", 88, "A", false, ["chill", "focus"], 80),
        t("Hilo Rojo", "lofi", 84, "C", true, ["melancholic", "focus"], 78),
      ]},
    ],
  },
  {
    name: "Orbit & Moss", country: "Norway", verified: false, hue: 195,
    bio: "Ambient electronica that sits somewhere between a forest and a satellite.",
    albums: [
      { title: "Low Earth", type: "EP", year: 2026, month: 10, label: "Stillwater", description: "Orbital lullabies.", tracks: [
        t("Low Earth", "ambient", 74, "E", false, ["dreamy", "focus"], 92),
        t("Signal Fern", "downtempo", 96, "C", false, ["chill", "uplifting"], 84),
        t("Aurora Telemetry", "ambient", 68, "Eb", true, ["night", "dreamy"], 98),
      ]},
    ],
  },
];

const NOTE: Record<string, number> = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, "F#": 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
export const keyRootMidi = (key: string) => 48 + (NOTE[key] ?? 9); // octave 3

/** Estimates descriptive features from generation parameters (documented as estimates). */
export function estimateFeatures(tr: DemoTrack, jitter: number) {
  const base: Record<Style, { e: number; d: number; a: number }> = {
    lofi: { e: 0.3, d: 0.55, a: 0.6 }, chillhop: { e: 0.42, d: 0.62, a: 0.5 }, synthwave: { e: 0.7, d: 0.6, a: 0.1 },
    house: { e: 0.74, d: 0.82, a: 0.12 }, techno: { e: 0.86, d: 0.75, a: 0.05 }, ambient: { e: 0.12, d: 0.2, a: 0.7 },
    "drum-and-bass": { e: 0.88, d: 0.6, a: 0.08 }, downtempo: { e: 0.38, d: 0.5, a: 0.45 },
  };
  const b = base[tr.style];
  const c = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 100) / 100;
  const happy = tr.moods.includes("uplifting") ? 0.2 : tr.moods.includes("melancholic") ? -0.2 : 0;
  return {
    energy: c(b.e + (jitter - 0.5) * 0.12 + (tr.moods.includes("energetic") ? 0.06 : 0)),
    danceability: c(b.d + (jitter - 0.5) * 0.1),
    acousticness: c(b.a + (0.5 - jitter) * 0.1),
    valence: c((tr.minor ? 0.38 : 0.62) + happy + (jitter - 0.5) * 0.1),
  };
}
