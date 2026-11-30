// SPDX-License-Identifier: AGPL-3.0-only
// Discovers plugins from the repository's /plugins directory (manifest.json + index.js each).
import "server-only";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { manifestSchema, type PluginManifest } from "@openfy/plugins";

const dir = process.env.PLUGINS_DIR ? resolve(process.env.PLUGINS_DIR) : resolve(process.cwd(), "../../plugins");
let cache: { at: number; items: { manifest: PluginManifest; code: string }[] } | null = null;

export async function listPlugins() {
  if (cache && Date.now() - cache.at < 30_000) return cache.items;
  const items: { manifest: PluginManifest; code: string }[] = [];
  let entries: string[] = [];
  try { entries = await readdir(dir); } catch { /* no plugins dir */ }
  for (const name of entries) {
    try {
      const manifest = manifestSchema.parse(JSON.parse(await readFile(join(dir, name, "manifest.json"), "utf8")));
      const code = await readFile(join(dir, name, "index.js"), "utf8");
      if (code.length > 200_000) continue;
      items.push({ manifest, code });
    } catch (e) {
      console.warn(`[plugins] skipping ${name}:`, (e as Error).message);
    }
  }
  cache = { at: Date.now(), items };
  return items;
}
