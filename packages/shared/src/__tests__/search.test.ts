import { describe, expect, it } from "vitest";
import { fitsDuration, matchScore, normalizeSearch, rankResults, suggest } from "../search";

describe("normalizeSearch", () => {
  it("drops accents, case and punctuation", () => {
    expect(normalizeSearch("  Canción — ÁÉÍ!  ")).toBe("cancion aei");
    expect(normalizeSearch("AC/DC")).toBe("ac dc");
  });
});

describe("matchScore", () => {
  it("prefers exact titles, then artists, prefixes and words anywhere", () => {
    const exact = matchScore("despacito", { title: "Despacito", artist: "Luis Fonsi" });
    const artist = matchScore("luis fonsi", { title: "Échame la culpa", artist: "Luis Fonsi" });
    const prefix = matchScore("despa", { title: "Despacito (Remix)", artist: "Luis Fonsi" });
    const word = matchScore("fonsi despacito", { title: "Despacito", artist: "Luis Fonsi" });
    const none = matchScore("metallica", { title: "Despacito", artist: "Luis Fonsi" });
    expect(exact).toBeGreaterThan(prefix);
    expect(artist).toBeGreaterThan(prefix);
    expect(word).toBeGreaterThan(0.5);
    expect(none).toBe(0);
  });
  it("matches across accents and punctuation", () => {
    expect(matchScore("cancion", { title: "Canción", artist: "X" })).toBeGreaterThanOrEqual(3);
  });
});

describe("rankResults", () => {
  const items = [
    { title: "Despacito (Live)", artist: "Luis Fonsi", durationMs: 250_000, plays: 1_000 },
    { title: "Despacito", artist: "Luis Fonsi", durationMs: 229_000, plays: 8_000_000_000 },
    { title: "Something else", artist: "Despacito Fans", durationMs: 3_600_000, plays: null },
  ];
  it("ranks the best match first, popularity breaking ties", () => {
    expect(rankResults(items, "despacito", "relevance", (x) => x).map((x) => x.title)).toEqual(["Despacito", "Despacito (Live)", "Something else"]);
  });
  it("sorts by plays, title and length", () => {
    expect(rankResults(items, "x", "plays", (x) => x)[0]!.title).toBe("Despacito");
    expect(rankResults(items, "x", "title", (x) => x).map((x) => x.title)).toEqual(["Despacito", "Despacito (Live)", "Something else"]);
    expect(rankResults(items, "x", "shortest", (x) => x)[0]!.title).toBe("Despacito");
    expect(rankResults(items, "x", "longest", (x) => x)[0]!.title).toBe("Something else");
  });
});

describe("duration filters", () => {
  it("buckets songs, mixes and unknown lengths", () => {
    expect(fitsDuration(120_000, "short")).toBe(true);
    expect(fitsDuration(240_000, "medium")).toBe(true);
    expect(fitsDuration(3_600_000, "long")).toBe(true);
    expect(fitsDuration(240_000, "long")).toBe(false);
    expect(fitsDuration(0, "any")).toBe(true);
    expect(fitsDuration(0, "short")).toBe(false);
  });
});

describe("suggest", () => {
  it("completes from known names, prefixes first, without duplicates", () => {
    expect(suggest("bad", ["Bad Bunny", "Bad Bunny", "Tiny Bad", "Badlands", "Other"])).toEqual(["Badlands", "Bad Bunny", "Tiny Bad"]);
    expect(suggest("", ["x"])).toEqual([]);
  });
});
