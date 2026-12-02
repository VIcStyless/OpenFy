// SPDX-License-Identifier: AGPL-3.0-only
// A small on-disk cache (CACHE_DIR) for provider answers that are limited per day — YouTube allows
// about 100 searches a day per project — so they survive restarts and auto-stopped machines.
// Entries expire; files untouched for a week are swept. Losing the cache only costs API calls.
import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "../env";

const WEEK = 7 * 86_400_000;
let ready: Promise<boolean> | null = null;
let lastSweep = 0;

const ensure = () => (ready ??= mkdir(env.cacheDir, { recursive: true }).then(() => true, () => false));
const fileFor = (key: string) => join(env.cacheDir, `${createHash("sha256").update(key).digest("hex").slice(0, 40)}.json`);

export async function diskGet<T>(key: string): Promise<{ value: T; expiresAt: number } | null> {
  try {
    const raw = JSON.parse(await readFile(fileFor(key), "utf8")) as { key?: string; expiresAt?: number; value: T };
    if (raw.key !== key || typeof raw.expiresAt !== "number" || raw.expiresAt <= Date.now()) return null;
    return { value: raw.value, expiresAt: raw.expiresAt };
  } catch {
    return null;
  }
}

export async function diskSet(key: string, value: unknown, ttlMs: number): Promise<void> {
  if (!(await ensure())) return;
  const file = fileFor(key);
  const tmp = `${file}.${process.pid}.${Date.now().toString(36)}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify({ key, expiresAt: Date.now() + ttlMs, value }));
    await rename(tmp, file);
  } catch {
    await unlink(tmp).catch(() => undefined);
  }
  if (Date.now() - lastSweep > 6 * 3_600_000) void sweep();
}

async function sweep() {
  lastSweep = Date.now();
  try {
    for (const name of await readdir(env.cacheDir)) {
      if (!name.endsWith(".json") && !name.endsWith(".tmp")) continue;
      const path = join(env.cacheDir, name);
      const s = await stat(path).catch(() => null);
      if (s && Date.now() - s.mtimeMs > WEEK) await unlink(path).catch(() => undefined);
    }
  } catch { /* nothing to sweep */ }
}
