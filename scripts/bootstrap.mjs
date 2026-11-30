#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// One-command local setup: .env → Prisma client → migrations → demo audio + seed.
// Safe to re-run: never overwrites an existing .env and skips seeding a seeded database.

import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import net from "node:net";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = join(root, ".env");

if (!existsSync(envPath)) {
  copyFileSync(join(root, ".env.example"), envPath);
  const content = readFileSync(envPath, "utf8").replace("REALTIME_SECRET=change-me", `REALTIME_SECRET=${randomBytes(32).toString("hex")}`);
  writeFileSync(envPath, content, { mode: 0o600 });
  console.log("✓ Created .env with a fresh REALTIME_SECRET");
} else {
  console.log("✓ Using existing .env (not modified)");
}
process.loadEnvFile(envPath);

const run = (cmd, args) => {
  console.log(`\n$ ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { cwd: root, stdio: "inherit", env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

const portOpen = (port) =>
  new Promise((res) => {
    const s = net.connect({ host: "127.0.0.1", port }, () => { s.end(); res(true); });
    s.on("error", () => res(false));
  });

run("pnpm", ["--filter", "@openfy/database", "generate"]);

let db = null;
if (process.env.EMBEDDED_DB === "1") {
  const port = Number(new URL(process.env.DATABASE_URL).port || 5432);
  if (!(await portOpen(port))) {
    console.log("\n$ starting embedded PostgreSQL for setup…");
    db = spawn("pnpm", ["--filter", "@openfy/database", "db:dev"], { cwd: root, stdio: "inherit", env: process.env });
    for (let i = 0; i < 60 && !(await portOpen(port)); i++) await new Promise((r) => setTimeout(r, 500));
  }
}

try {
  run("pnpm", ["--filter", "@openfy/database", "migrate:deploy"]);
  run("pnpm", ["--filter", "@openfy/database", "seed", ...process.argv.slice(2)]);
} finally {
  if (db) db.kill("SIGINT");
}
console.log("\n✓ OpenFy is ready. Start it with:  pnpm dev   → http://localhost:3000");
