import { describe, expect, it } from "vitest";
import {
  bpmCompatibility,
  can,
  computeStats,
  computeTasteProfile,
  evaluateSmartPlaylist,
  generateCoverSvg,
  keyCompatibility,
  orderMix,
  parseVibe,
  radioStation,
  rankByVibe,
  recommendForProfile,
  slugify,
  formatDuration,
  type SmartTrack,
  type TrackFeatures,
} from "../index";

const now = new Date("2026-06-01T12:00:00Z");
const mk = (id: string, o: Partial<TrackFeatures> = {}): SmartTrack => ({
  id,
  artistId: o.artistId ?? "a1",
  artistName: "Artist " + (o.artistId ?? "a1"),
  genre: o.genre ?? "lofi",
  moods: o.moods ?? ["chill"],
  bpm: o.bpm === undefined ? 85 : o.bpm,
  camelotKey: o.camelotKey === undefined ? "8A" : o.camelotKey,
  energy: o.energy ?? 0.4,
  valence: o.valence ?? 0.5,
  danceability: o.danceability ?? 0.5,
  acousticness: o.acousticness ?? 0.5,
  playCount: o.playCount ?? 0,
  durationMs: o.durationMs ?? 180_000,
  releaseDate: o.releaseDate ?? "2025-01-01",
});

describe("format helpers", () => {
  it("formats durations", () => {
    expect(formatDuration(61_000)).toBe("1:01");
    expect(formatDuration(3_725_000)).toBe("1:02:05");
    expect(formatDuration(-5)).toBe("0:00");
  });
  it("slugifies safely", () => {
    expect(slugify("Ñoño & Friends!!")).toBe("nono-friends");
    expect(slugify("   ")).toBe("item");
  });
});

describe("rbac", () => {
  it("denies by default and grants admins everything", () => {
    expect(can("USER", "admin:access")).toBe(false);
    expect(can(null, "admin:access")).toBe(false);
    expect(can("MODERATOR", "reports:review")).toBe(true);
    expect(can("MODERATOR", "users:roles")).toBe(false);
    expect(can("ADMIN", "users:roles")).toBe(true);
    expect(can("ARTIST", "uploads:create")).toBe(true);
    expect(can("ARTIST", "catalog:publish")).toBe(false);
  });
});

describe("OpenFy Mix", () => {
  it("scores Camelot neighbours highly and clashes low", () => {
    expect(keyCompatibility("8A", "8A")).toBe(1);
    expect(keyCompatibility("8A", "9A")).toBeGreaterThan(0.85);
    expect(keyCompatibility("12A", "1A")).toBeGreaterThan(0.85); // wraps around the wheel
    expect(keyCompatibility("8A", "8B")).toBeGreaterThan(0.8);
    expect(keyCompatibility("8A", "2B")).toBeLessThan(0.3);
    expect(keyCompatibility(null, "2B")).toBe(0.5);
  });
  it("treats half/double time as compatible", () => {
    expect(bpmCompatibility(120, 120)).toBe(1);
    expect(bpmCompatibility(87, 174)).toBe(1);
    expect(bpmCompatibility(120, 150)).toBe(0);
  });
  it("orders a set to improve transitions and keeps every track", () => {
    const tracks = [
      mk("t1", { camelotKey: "8A", bpm: 120, energy: 0.3 }),
      mk("t2", { camelotKey: "2B", bpm: 90, energy: 0.9 }),
      mk("t3", { camelotKey: "9A", bpm: 122, energy: 0.5 }),
      mk("t4", { camelotKey: "10A", bpm: 124, energy: 0.7 }),
      mk("t5", { camelotKey: "3B", bpm: 92, energy: 0.8 }),
    ];
    const res = orderMix(tracks, "rise");
    expect(new Set(res.order)).toEqual(new Set(tracks.map((t) => t.id)));
    expect(res.transitions).toHaveLength(4);
    expect(res.order[0]).toBe("t1"); // lowest energy starts a rising curve
    const naive = orderMix([tracks[0]!, tracks[1]!], "steady");
    expect(res.averageScore).toBeGreaterThan(naive.averageScore);
  });
  it("handles large inputs quickly", () => {
    const many = Array.from({ length: 200 }, (_, i) => mk("x" + i, { bpm: 80 + (i % 60), camelotKey: `${(i % 12) + 1}A`, energy: (i % 10) / 10 }));
    const t0 = performance.now();
    expect(orderMix(many).order).toHaveLength(200);
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});

describe("OpenFy DNA & Discover", () => {
  const catalog = [
    mk("s1", { genre: "synthwave", moods: ["night"], energy: 0.8, artistId: "a1", playCount: 10 }),
    mk("s2", { genre: "synthwave", moods: ["night"], energy: 0.75, artistId: "a2", playCount: 5 }),
    mk("s3", { genre: "synthwave", moods: ["energetic"], energy: 0.85, artistId: "a2", playCount: 1 }),
    mk("l1", { genre: "lofi", moods: ["chill"], energy: 0.2, artistId: "a3", playCount: 100 }),
    mk("l2", { genre: "lofi", moods: ["focus"], energy: 0.25, artistId: "a3", playCount: 90 }),
  ];
  const map = new Map(catalog.map((t) => [t.id, t]));
  const listens = Array.from({ length: 30 }, (_, i) => ({
    trackId: i % 2 ? "s1" : "s2",
    playedAt: new Date(now.getTime() - i * 3_600_000 * 5),
    msPlayed: 180_000,
    completed: true,
    skipped: false,
  }));

  it("builds a profile reflecting listening", () => {
    const p = computeTasteProfile({ tracks: map, listens, now });
    expect(p.genres[0]?.key).toBe("synthwave");
    expect(p.energy).toBeGreaterThan(0.7);
    expect(p.archetype.name).not.toBe("Blank Canvas");
    expect(p.hourHistogram.reduce((a, b) => a + b, 0)).toBe(30);
  });

  it("empty history yields a blank profile", () => {
    const p = computeTasteProfile({ tracks: map, listens: [], now });
    expect(p.archetype.name).toBe("Blank Canvas");
    expect(p.confidence).toBe(0);
  });

  it("recommends unheard tracks matching taste and excludes requested ids", () => {
    const p = computeTasteProfile({ tracks: map, listens, now });
    const recent = new Map([["s1", now.getTime()], ["s2", now.getTime()]]);
    const recs = recommendForProfile(p, { candidates: catalog, recentlyPlayed: recent, now, exclude: new Set(["l2"]) });
    expect(recs[0]?.trackId).toBe("s3");
    expect(recs.find((r) => r.trackId === "l2")).toBeUndefined();
  });

  it("cold start falls back to popularity", () => {
    const p = computeTasteProfile({ tracks: map, listens: [], now });
    const recs = recommendForProfile(p, { candidates: catalog, now });
    expect(recs[0]?.trackId).toBe("l1");
  });

  it("radio prefers seed genre and continues without repeats", () => {
    const first = radioStation({ type: "genre", slug: "lofi" }, { candidates: catalog, limit: 2 });
    expect(first.map((r) => r.trackId).sort()).toEqual(["l1", "l2"]);
    const next = radioStation({ type: "genre", slug: "lofi" }, { candidates: catalog, exclude: new Set(first.map((r) => r.trackId)), round: 1, limit: 3 });
    expect(next.some((r) => r.trackId.startsWith("l"))).toBe(false);
  });
});

describe("Smart playlists & vibes", () => {
  const tracks = [
    mk("a", { genre: "house", bpm: 124, energy: 0.8, playCount: 3 }),
    mk("b", { genre: "house", bpm: 100, energy: 0.6, playCount: 9 }),
    mk("c", { genre: "ambient", bpm: 70, energy: 0.1, moods: ["dreamy"] }),
  ];
  it("evaluates all/any rules with sorting and limits", () => {
    expect(evaluateSmartPlaylist(tracks, { match: "all", rules: [{ field: "genre", op: "is", value: "house" }, { field: "bpm", op: "gte", value: 110 }], limit: 10, sort: "popular" }, { liked: new Set() })).toEqual(["a"]);
    expect(evaluateSmartPlaylist(tracks, { match: "any", rules: [{ field: "mood", op: "is", value: "dreamy" }, { field: "bpm", op: "between", value: [95, 105] }], limit: 10, sort: "popular" }, { liked: new Set() })).toEqual(["b", "c"]);
    expect(evaluateSmartPlaylist(tracks, { match: "all", rules: [{ field: "liked", op: "is", value: true }], limit: 1, sort: "popular" }, { liked: new Set(["c", "a"]) })).toEqual(["a"]);
  });
  it("parses English and Spanish vibes", () => {
    const en = parseVibe("late night drive, 90 bpm");
    expect(en.moods).toContain("night");
    expect(en.bpm).toEqual([84, 96]);
    const es = parseVibe("música tranquila para estudiar");
    expect(es.moods).toEqual(expect.arrayContaining(["focus", "chill"]));
    expect(rankByVibe(tracks, parseVibe("dreamy ambient"))[0]?.trackId).toBe("c");
  });
});

describe("Statistics & Wrapped", () => {
  it("aggregates totals, streaks and top lists", () => {
    const rows = [0, 1, 2, 4].map((d, i) => ({
      trackId: i % 2 ? "t1" : "t2",
      artistId: "a1",
      genre: "lofi",
      moods: ["chill"],
      playedAt: new Date(now.getTime() - d * 86_400_000),
      msPlayed: 60_000,
    }));
    const s = computeStats(rows, { from: new Date(now.getTime() - 10 * 86_400_000), to: now });
    expect(s.totalMs).toBe(240_000);
    expect(s.plays).toBe(4);
    expect(s.longestStreakDays).toBe(3);
    expect(s.topGenres[0]).toMatchObject({ slug: "lofi", share: 1 });
    expect(s.daily.length).toBeGreaterThanOrEqual(10);
  });
});

describe("generative artwork", () => {
  it("is deterministic and escapes labels", () => {
    const a = generateCoverSvg({ seed: "x", kind: "album", label: "<b>&" });
    expect(a).toBe(generateCoverSvg({ seed: "x", kind: "album", label: "<b>&" }));
    expect(a).toContain("&lt;b&gt;&amp;");
    expect(a).not.toContain("<b>");
  });
});
