import { describe, expect, it } from "vitest";
import { smartShuffle } from "../algorithms/shuffle";
import { seededRandom } from "../format";

const songs = (spec: Record<string, number>) => Object.entries(spec).flatMap(([a, n]) => Array.from({ length: n }, (_, i) => ({ id: `${a}${i}`, artist: a })));
const adjacentRepeats = (list: { artist: string }[]) => list.filter((t, i) => i > 0 && list[i - 1]!.artist === t.artist).length;

describe("smartShuffle", () => {
  it("keeps every song exactly once", () => {
    const input = songs({ a: 5, b: 3, c: 7, d: 1 });
    const out = smartShuffle(input, (t) => t.artist, seededRandom(3));
    expect(out).toHaveLength(input.length);
    expect(new Set(out.map((t) => t.id))).toEqual(new Set(input.map((t) => t.id)));
  });

  it("never repeats an artist back to back when that's possible", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const out = smartShuffle(songs({ a: 4, b: 4, c: 3, d: 2 }), (t) => t.artist, seededRandom(seed));
      expect(adjacentRepeats(out)).toBe(0);
    }
    // One artist with exactly half the songs can still be spread out.
    for (let seed = 1; seed <= 100; seed++) expect(adjacentRepeats(smartShuffle(songs({ a: 5, b: 3, c: 2 }), (t) => t.artist, seededRandom(seed)))).toBe(0);
  });

  it("does the best it can when one artist dominates", () => {
    const out = smartShuffle(songs({ a: 8, b: 2 }), (t) => t.artist, seededRandom(9));
    expect(adjacentRepeats(out)).toBe(5); // 8 a's need at least 7 gaps; only 2 b's to fill them
  });

  it("is random but reproducible with a seed", () => {
    const input = songs({ a: 6, b: 6, c: 6 });
    const x = smartShuffle(input, (t) => t.artist, seededRandom(1)).map((t) => t.id).join();
    const y = smartShuffle(input, (t) => t.artist, seededRandom(1)).map((t) => t.id).join();
    const z = smartShuffle(input, (t) => t.artist, seededRandom(2)).map((t) => t.id).join();
    expect(x).toBe(y);
    expect(x).not.toBe(z);
  });
});
