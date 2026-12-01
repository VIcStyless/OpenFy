// SPDX-License-Identifier: AGPL-3.0-only
// Themes are plain JSON token files in /themes — easy for the community to contribute.
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { themeSchema } from "@openfy/shared";
import { route } from "@/server/http";

const dir = process.env.THEMES_DIR ? resolve(process.env.THEMES_DIR) : resolve(process.cwd(), "../../themes");

export const GET = route({ auth: "optional" }, async () => {
  let files: string[] = [];
  try { files = (await readdir(dir)).filter((f) => f.endsWith(".json")); } catch { /* none */ }
  const items = [];
  for (const f of files) {
    try { items.push(themeSchema.parse(JSON.parse(await readFile(join(dir, f), "utf8")))); } catch (e) { console.warn(`[themes] invalid ${f}:`, (e as Error).message); }
  }
  return new Response(JSON.stringify({ items: items.sort((a, b) => (a.id === "midnight" ? -1 : b.id === "midnight" ? 1 : a.name.localeCompare(b.name))) }), {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300" },
  });
});
