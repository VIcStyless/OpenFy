// SPDX-License-Identifier: AGPL-3.0-only
// Fixed-window rate limiter (in-memory, per process). For multi-instance deployments put a
// shared limiter (e.g. at the reverse proxy) in front — see docs/SELF_HOSTING.md.
import "server-only";

const buckets = new Map<string, { count: number; resetAt: number }>();
let lastSweep = Date.now();

export function rateLimit(key: string, max: number, windowSec: number): { ok: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  if (now - lastSweep > 60_000) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    lastSweep = now;
  }
  let b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + windowSec * 1000 };
    buckets.set(key, b);
  }
  b.count++;
  return { ok: b.count <= max, remaining: Math.max(0, max - b.count), retryAfterSec: Math.ceil((b.resetAt - now) / 1000) };
}

/**
 * A limiter that counts only failures (e.g. wrong passwords): `blocked()` checks without counting,
 * `fail()` records one, `clear()` resets after a success.
 */
export function failureLimiter(key: string, max: number, windowSec: number) {
  return {
    blocked: () => {
      const b = buckets.get(key);
      return !!b && b.resetAt > Date.now() && b.count >= max;
    },
    fail: () => { rateLimit(key, max, windowSec); },
    clear: () => { buckets.delete(key); },
  };
}
