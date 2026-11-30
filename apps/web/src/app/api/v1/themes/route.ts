// SPDX-License-Identifier: AGPL-3.0-only
// Themes are plain JSON token files in /themes — easy for the community to contribute.
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { z } from "zod";
import { route } from "@/server/http";

const color = z.string().regex(/^(#[0-9a-fA-F]{6}|\d{1,3} \d{1,3} \d{1,3})$/);
const themeSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,32}$/),
  name: z.string().max(60),
  author: z.string().max(80),
  tokens: z.object({ bg: color, surface: color, card: color, elevated: color, fg: color, muted: color, accent: color, "accent-2": color, "accent-fg": color, glow: color }),
});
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
