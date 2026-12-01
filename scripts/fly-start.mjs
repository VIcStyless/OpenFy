#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Container entrypoint for the single-machine Fly.io deployment (see docs/SELF_HOSTING.md).
// 1. Start the embedded PostgreSQL (EMBEDDED_DB=1) on the volume and apply migrations.
// 2. Production setup (taxonomy + first administrator from ADMIN_* secrets), or — only with
//    SEED_DEMO_CONTENT=1 — the demo catalog and demo accounts (copied/seeded once).
// 3. Run web + realtime via scripts/start.mjs.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import net from "node:net";

const demo = process.env.SEED_DEMO_CONTENT === "1";
const seedAudio = "/app/storage-seed/audio";
const storage = process.env.STORAGE_DIR ?? "/data/storage";
mkdirSync(storage, { recursive: true });
if (demo && existsSync(seedAudio)) cpSync(seedAudio, `${storage}/audio`, { recursive: true, force: false, errorOnExist: false });

const run = (args) => {
  const r = spawnSync("pnpm", args, { stdio: "inherit", env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
const portOpen = (port) => new Promise((res) => {
  const s = net.connect({ host: "127.0.0.1", port }, () => { s.end(); res(true); });
  s.on("error", () => res(false));
});

// One-off cleanups (see docs/SELF_HOSTING.md): OPENFY_REMOVE_DEMO (demo content) and
// OPENFY_REMOVE_TEST_DATA (leftovers of browser tests run against this instance). =dry-run lists what
// would be removed; =confirm first copies the database directory, then deletes. Runs before the app connects.
const removeDemo = process.env.OPENFY_REMOVE_DEMO;
const removeTests = process.env.OPENFY_REMOVE_TEST_DATA;
if ((removeDemo === "confirm" || removeTests === "confirm") && process.env.EMBEDDED_DB === "1" && process.env.OPENFY_PGLITE_DIR && existsSync(process.env.OPENFY_PGLITE_DIR)) {
  const backup = `/data/backup-pglite-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  cpSync(process.env.OPENFY_PGLITE_DIR, backup, { recursive: true });
  console.log(`[fly-start] database copied to ${backup}`);
}

if (process.env.EMBEDDED_DB === "1") {
  const port = Number(new URL(process.env.DATABASE_URL).port || 5432);
  spawn("pnpm", ["--filter", "@openfy/database", "db:dev"], { stdio: "inherit", env: process.env });
  for (let i = 0; i < 120 && !(await portOpen(port)); i++) await new Promise((r) => setTimeout(r, 500));
}
run(["--filter", "@openfy/database", "migrate:deploy"]);
if (removeDemo === "dry-run" || removeDemo === "confirm") run(["--filter", "@openfy/database", "prod:remove-demo", ...(removeDemo === "confirm" ? ["--", "--confirm"] : [])]);
if (removeTests === "dry-run" || removeTests === "confirm") run(["--filter", "@openfy/database", "prod:remove-test-data", ...(removeTests === "confirm" ? ["--", "--confirm"] : [])]);
if (demo) run(["--filter", "@openfy/database", "seed"]); // no-op when already seeded
else run(["--filter", "@openfy/database", "prod:init"]);
if (process.env.EDGE_PORT) await import("./edge-proxy.mjs");
await import("./start.mjs");
