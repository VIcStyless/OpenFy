// SPDX-License-Identifier: AGPL-3.0-only
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { slugify } from "@openfy/shared";

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/** Loads the repository root .env (if present) without overriding existing variables. */
export function loadRootEnv() {
  const f = join(repoRoot, ".env");
  if (existsSync(f)) process.loadEnvFile(f);
}

export function storageDir(): string {
  const d = process.env.STORAGE_DIR || "./storage";
  return isAbsolute(d) ? d : join(repoRoot, d);
}

export function hasFfmpeg(): boolean {
  if (process.env.OPENFY_NO_FFMPEG === "1") return false;
  return spawnSync("ffmpeg", ["-version"]).status === 0;
}

export function demoAudioKey(artist: string, title: string, ext: "mp3" | "wav") {
  return `audio/demo/${slugify(artist)}--${slugify(title)}.${ext}`;
}

/** Finds an existing demo audio file regardless of extension. */
export function findDemoAudio(artist: string, title: string): { key: string; ext: "mp3" | "wav" } | null {
  for (const ext of ["mp3", "wav"] as const) {
    const key = demoAudioKey(artist, title, ext);
    if (existsSync(join(storageDir(), key))) return { key, ext };
  }
  return null;
}

export const listDir = (d: string) => (existsSync(d) ? readdirSync(d) : []);
