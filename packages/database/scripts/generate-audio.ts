// SPDX-License-Identifier: AGPL-3.0-only
// Renders the demo catalog to audio files in STORAGE_DIR/audio/demo/.
// Uses ffmpeg (if installed) to encode MP3 with ID3 tags; otherwise writes WAV.
//   pnpm --filter @openfy/database audio:generate [--force]

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO_CATALOG, keyRootMidi } from "./catalog";
import { renderSong, SR, toPcm16, wavFile } from "./synth";
import { storageDir, demoAudioKey, findDemoAudio, hasFfmpeg } from "./paths";

const force = process.argv.includes("--force");

export function generateDemoAudio(log = console.log) {
  const dir = join(storageDir(), "audio", "demo");
  mkdirSync(dir, { recursive: true });
  const ffmpeg = hasFfmpeg();
  if (!ffmpeg) log("ffmpeg not found — writing WAV files (larger, but universally playable).");
  let seed = 1000, made = 0, skipped = 0;
  for (const artist of DEMO_CATALOG) {
    for (const album of artist.albums) {
      album.tracks.forEach((tr, i) => {
        seed += 17;
        const key = demoAudioKey(artist.name, tr.title, ffmpeg ? "mp3" : "wav");
        const out = join(storageDir(), key);
        if (!force && (existsSync(out) || findDemoAudio(artist.name, tr.title))) { skipped++; return; }
        const bars = Math.max(16, Math.round((tr.seconds * tr.bpm) / 240));
        const t0 = Date.now();
        const song = renderSong({ seed, bpm: tr.bpm, root: keyRootMidi(tr.key), minor: tr.minor, style: tr.style, bars });
        const pcm = toPcm16(song.left, song.right);
        if (ffmpeg) {
          const res = spawnSync("ffmpeg", [
            "-y", "-loglevel", "error", "-f", "s16le", "-ar", String(SR), "-ac", "2", "-i", "pipe:0",
            "-codec:a", "libmp3lame", "-b:a", "160k", "-id3v2_version", "3",
            "-metadata", `title=${tr.title}`, "-metadata", `artist=${artist.name}`, "-metadata", `album=${album.title}`,
            "-metadata", `track=${i + 1}`, "-metadata", `date=${album.year}`, "-metadata", `genre=${tr.style}`,
            "-metadata", `TBPM=${tr.bpm}`, "-metadata", `TKEY=${tr.key}${tr.minor ? "m" : ""}`,
            "-metadata", "copyright=CC0 1.0 — OpenFy demo catalog (generated)",
            out,
          ], { input: pcm, maxBuffer: 1 << 30 });
          if (res.status !== 0) throw new Error(`ffmpeg failed for ${tr.title}: ${res.stderr?.toString()}`);
        } else {
          writeFileSync(out, wavFile(pcm));
        }
        made++;
        log(`  ♪ ${artist.name} — ${tr.title} (${tr.bpm} BPM, ${tr.key}${tr.minor ? "m" : ""}, ${song.durationSec.toFixed(0)}s) in ${Date.now() - t0}ms`);
      });
    }
  }
  log(`Demo audio ready: ${made} generated, ${skipped} already present.`);
}

if (import.meta.url === `file://${process.argv[1]}`) generateDemoAudio();
