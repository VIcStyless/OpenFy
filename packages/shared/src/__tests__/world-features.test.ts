import { describe, expect, it } from "vitest";
import { buildForYou, genreKey, genrePrior, normalizeGenre, worldTrackFeatures, type ForYouCandidate } from "../algorithms/world-features";
import { youtubeTopicGenre } from "../world";

describe("genres", () => {
  it("normalizes provider genre names and merges them with catalog genres", () => {
    expect(normalizeGenre("Hip-Hop/Rap")).toBe("hip-hop-rap");
    expect(normalizeGenre("Drum & Bass")).toBe("drum-and-bass");
    expect(normalizeGenre("R&B/Soul")).toBe("r-and-b-soul");
    expect(genreKey("House")).toBe("house");
    expect(genreKey("Lo-Fi")).toBe("lofi");
    expect(genreKey("Hip-Hop/Rap")).toBe("Hip-Hop/Rap");
    expect(genreKey("  ")).toBeNull();
  });

  it("gives typical features for known genres only", () => {
    expect(genrePrior("Metal")!.energy).toBeGreaterThan(genrePrior("Ambient")!.energy);
    expect(genrePrior("Unheard-of genre")).toBeNull();
    const f = worldTrackFeatures({ key: "youtube:x", artistKey: "youtube:UC1", genre: "Latin", durationMs: 200_000 });
    expect(f.genre).toBe("Latin");
    expect(f.danceability).toBeGreaterThan(0.7);
    expect(worldTrackFeatures({ key: "k", artistKey: "a", genre: null, durationMs: 1 }).energy).toBeNull();
  });

  it("maps YouTube music topics to the most specific genre", () => {
    const w = (s: string) => `https://en.wikipedia.org/wiki/${s}`;
    expect(youtubeTopicGenre([w("Music"), w("Hip_hop_music"), w("Music_of_Latin_America")])).toBe("Latin");
    expect(youtubeTopicGenre([w("Pop_music"), w("Electronic_music")])).toBe("Electronic");
    expect(youtubeTopicGenre([w("Music")])).toBeNull();
    expect(youtubeTopicGenre(undefined)).toBeNull();
  });
});

describe("buildForYou", () => {
  const c = (key: string, artistKey: string, source: ForYouCandidate["source"] = "familiar"): ForYouCandidate => ({ key, artistKey, source, reason: `r-${key}` });
  const base = { playCounts: new Map<string, number>(), recent: new Set<string>(), knownArtists: new Set(["a", "b"]), seed: 1, limit: 10 };

  it("skips recent and often-played songs and caps each artist", () => {
    const picks = buildForYou({
      ...base,
      candidates: [c("1", "a"), c("2", "a"), c("3", "a"), c("4", "b"), c("5", "x", "related"), c("6", "y", "chart"), c("7", "b")],
      recent: new Set(["7"]),
      playCounts: new Map([["4", 5]]),
    });
    const keys = picks.map((p) => p.key);
    expect(keys).not.toContain("7");
    expect(keys).not.toContain("4");
    expect(picks.filter((p) => p.key <= "3").length).toBeLessThanOrEqual(2);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("never puts the same artist twice in a row while others are available", () => {
    const candidates = [c("1", "a"), c("2", "a"), c("3", "b"), c("4", "b"), c("5", "x", "related"), c("6", "y", "related")];
    const picks = buildForYou({ ...base, candidates });
    const artists = picks.map((p) => candidates.find((x) => x.key === p.key)!.artistKey);
    for (let i = 1; i < artists.length; i++) expect(artists[i]).not.toBe(artists[i - 1]);
  });

  it("mixes in new artists and can return only new artists", () => {
    const candidates = [c("1", "a"), c("2", "b"), c("3", "a"), c("4", "b"), c("5", "x", "related"), c("6", "y", "chart"), c("7", "z", "genre")];
    const picks = buildForYou({ ...base, candidates, newArtistShare: 0.5 });
    expect(picks.filter((p) => p.isNewArtist).length).toBeGreaterThanOrEqual(3);
    const onlyNew = buildForYou({ ...base, candidates, onlyNewArtists: true });
    expect(onlyNew.every((p) => p.isNewArtist)).toBe(true);
    expect(onlyNew).toHaveLength(3);
  });

  it("is stable for the same seed", () => {
    const candidates = Array.from({ length: 30 }, (_, i) => c(String(i), `art${i % 7}`, i % 2 ? "chart" : "related"));
    expect(buildForYou({ ...base, candidates, seed: 42 })).toEqual(buildForYou({ ...base, candidates, seed: 42 }));
  });
});
