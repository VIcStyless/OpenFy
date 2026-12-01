// SPDX-License-Identifier: AGPL-3.0-only
// Smart shuffle: a random order that spreads each artist's songs apart, instead of a plain
// random permutation that often plays the same artist twice in a row.

/**
 * Shuffles `items` so the same artist doesn't come up back to back whenever another order allows
 * it. Each step picks among the other artists with a weight that grows with how many songs they
 * still have, so prolific artists are spread evenly instead of bunching up at the end.
 */
export function smartShuffle<T>(items: readonly T[], artistOf: (t: T) => string, random: () => number = Math.random): T[] {
  const groups = new Map<string, T[]>();
  for (const it of items) {
    const k = artistOf(it);
    const g = groups.get(k);
    if (g) g.push(it); else groups.set(k, [it]);
  }
  // Shuffle within each artist.
  for (const g of groups.values()) {
    for (let i = g.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [g[i], g[j]] = [g[j]!, g[i]!];
    }
  }
  const out: T[] = [];
  let last: string | null = null;
  while (groups.size) {
    const remaining = items.length - out.length;
    let pool = [...groups.entries()].filter(([k]) => k !== last);
    if (!pool.length) pool = [...groups.entries()];
    // An artist holding more than half of what's left must go now, or it can't be spread out.
    const urgent = pool.find(([, g]) => g.length > (remaining - 1) / 2 + 0.5);
    let pick: [string, T[]];
    if (urgent) pick = urgent;
    else {
      const weights = pool.map(([, g]) => g.length * g.length);
      let r = random() * weights.reduce((a, b) => a + b, 0);
      pick = pool[pool.length - 1]!;
      for (let i = 0; i < pool.length; i++) {
        r -= weights[i]!;
        if (r <= 0) { pick = pool[i]!; break; }
      }
    }
    const [key, g] = pick;
    out.push(g.pop()!);
    if (!g.length) groups.delete(key);
    last = key;
  }
  return out;
}
