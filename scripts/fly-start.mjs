#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Container entrypoint for the single-machine Fly.io deployment (see docs/SELF_HOSTING.md).
// 1. Copy the demo audio rendered at build time onto the persistent volume (first boot only).
// 2. Start the embedded PostgreSQL (EMBEDDED_DB=1) on the volume, apply migrations, seed once.
// 3. Run web + realtime via scripts/start.mjs.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import net from "node:net";

const seedAudio = "/app/storage-seed/audio";
const storage = process.env.STORAGE_DIR ?? "/data/storage";
mkdirSync(storage, { recursive: true });
if (existsSync(seedAudio)) cpSync(seedAudio, `${storage}/audio`, { recursive: true, force: false, errorOnExist: false });

const run = (args) => {
  const r = spawnSync("pnpm", args, { stdio: "inherit", env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
const portOpen = (port) => new Promise((res) => {
  const s = net.connect({ host: "127.0.0.1", port }, () => { s.end(); res(true); });
  s.on("error", () => res(false));
});

if (process.env.EMBEDDED_DB === "1") {
  const port = Number(new URL(process.env.DATABASE_URL).port || 5432);
  spawn("pnpm", ["--filter", "@openfy/database", "db:dev"], { stdio: "inherit", env: process.env });
  for (let i = 0; i < 120 && !(await portOpen(port)); i++) await new Promise((r) => setTimeout(r, 500));
}
run(["--filter", "@openfy/database", "migrate:deploy"]);
run(["--filter", "@openfy/database", "seed"]); // no-op when already seeded
if (process.env.EDGE_PORT) await import("./edge-proxy.mjs");
await import("./start.mjs");
