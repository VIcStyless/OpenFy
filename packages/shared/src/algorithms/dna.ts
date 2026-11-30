// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy DNA — a listener's musical taste profile computed from listening history + likes.

import { type ListenSignal, type TrackFeatures, listenWeight, normalizeWeights, normalizedEntropy, normBpm, val } from "./features";

export interface TasteProfile {
  totalListens: number;
  confidence: number; // 0..1, how much data backs this profile
  genres: { key: string; weight: number }[];
  moods: { key: string; weight: number }[];
  artists: { key: string; weight: number }[];
  energy: number;
  valence: number;
  danceability: number;
  acousticness: number;
  tempo: number; // normalised 0..1
  avgBpm: number | null;
  diversity: number; // 0..1 (artist entropy)
  discovery: number; // 0..1 share of distinct tracks among listens
  hourHistogram: number[]; // 24 buckets, raw counts
  peakHour: number | null;
  archetype: { name: string; description: string };
  traits: string[];
}

export function computeTasteProfile(input: {
  tracks: Map<string, TrackFeatures>;
  listens: ListenSignal[];
  likedTrackIds?: string[];
  now?: Date;
  timezoneOffsetMinutes?: number;
}): TasteProfile {
  const now = input.now ?? new Date();
  const tz = input.timezoneOffsetMinutes ?? 0;
  const genre = new Map<string, number>();
  const mood = new Map<string, number>();
  const artist = new Map<string, number>();
  const hours = new Array<number>(24).fill(0);
  let wSum = 0, energy = 0, valence = 0, dance = 0, acoustic = 0, tempo = 0, bpmSum = 0, bpmW = 0;
  const distinct = new Set<string>();

  const add = (t: TrackFeatures, w: number) => {
    if (w <= 0) return;
    wSum += w;
    if (t.genre) genre.set(t.genre, (genre.get(t.genre) ?? 0) + w);
    for (const m of t.moods) mood.set(m, (mood.get(m) ?? 0) + w / Math.max(1, t.moods.length));
    artist.set(t.artistId, (artist.get(t.artistId) ?? 0) + w);
    energy += val(t.energy) * w;
    valence += val(t.valence) * w;
    dance += val(t.danceability) * w;
    acoustic += val(t.acousticness) * w;
    tempo += normBpm(t.bpm) * w;
    if (t.bpm) { bpmSum += t.bpm * w; bpmW += w; }
  };

  for (const l of input.listens) {
    const t = input.tracks.get(l.trackId);
    if (!t) continue;
    distinct.add(l.trackId);
    add(t, listenWeight(l, t.durationMs, now));
    const hour = (new Date(new Date(l.playedAt).getTime() - tz * 60_000).getUTCHours() + 24) % 24;
    hours[hour] = (hours[hour] ?? 0) + 1;
  }
  for (const id of input.likedTrackIds ?? []) {
    const t = input.tracks.get(id);
    if (t) add(t, 1.5);
  }

  const d = wSum || 1;
  const artists = normalizeWeights(artist);
  const profile = {
    totalListens: input.listens.length,
    confidence: Math.min(1, input.listens.length / 150 + (input.likedTrackIds?.length ?? 0) / 60),
    genres: normalizeWeights(genre),
    moods: normalizeWeights(mood),
    artists,
    energy: wSum ? energy / d : 0.5,
    valence: wSum ? valence / d : 0.5,
    danceability: wSum ? dance / d : 0.5,
    acousticness: wSum ? acoustic / d : 0.5,
    tempo: wSum ? tempo / d : 0.5,
    avgBpm: bpmW ? Math.round(bpmSum / bpmW) : null,
    diversity: normalizedEntropy(artists.map((a) => a.weight)),
    discovery: input.listens.length ? distinct.size / input.listens.length : 0,
    hourHistogram: hours,
    peakHour: input.listens.length ? hours.indexOf(Math.max(...hours)) : null,
  };
  const { archetype, traits } = describe(profile);
  return { ...profile, archetype, traits };
}

function describe(p: Omit<TasteProfile, "archetype" | "traits">): { archetype: TasteProfile["archetype"]; traits: string[] } {
  const traits: string[] = [];
  if (p.peakHour != null && (p.peakHour >= 22 || p.peakHour < 5)) traits.push("Night owl");
  else if (p.peakHour != null && p.peakHour >= 5 && p.peakHour < 10) traits.push("Early riser");
  if (p.diversity > 0.8) traits.push("Wide-ranging");
  else if (p.diversity < 0.45 && p.totalListens > 10) traits.push("Loyal fan");
  if (p.discovery > 0.6) traits.push("Always digging");
  else if (p.discovery < 0.25 && p.totalListens > 10) traits.push("Comfort replayer");
  if (p.energy > 0.68) traits.push("High voltage");
  if (p.acousticness > 0.6) traits.push("Organic textures");
  if (p.danceability > 0.68) traits.push("Built to move");

  let archetype: TasteProfile["archetype"];
  if (p.totalListens === 0) archetype = { name: "Blank Canvas", description: "Start listening and your DNA will take shape." };
  else if (p.energy > 0.65 && p.valence > 0.55) archetype = { name: "Euphoric Voyager", description: "Bright, driving music that lifts the room." };
  else if (p.energy > 0.62) archetype = { name: "Midnight Pulse", description: "Intense, propulsive sounds with a darker edge." };
  else if (p.energy < 0.4 && p.valence < 0.45) archetype = { name: "Deep Drifter", description: "Introspective, atmospheric and slow-burning." };
  else if (p.energy < 0.45) archetype = { name: "Calm Architect", description: "Soft focus soundscapes for building and thinking." };
  else if (p.diversity > 0.8) archetype = { name: "Sonic Explorer", description: "Restless curiosity across genres and scenes." };
  else archetype = { name: "Groove Keeper", description: "Steady grooves, warm tones, perfectly balanced." };
  return { archetype, traits };
}
