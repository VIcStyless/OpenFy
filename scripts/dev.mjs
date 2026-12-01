#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Runs the whole stack for development: embedded DB (optional) + web + realtime.

import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import net from "node:net";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
if (existsSync(join(root, ".env"))) process.loadEnvFile(join(root, ".env"));
else if (!process.env.DATABASE_URL) {
  console.error("No .env found and DATABASE_URL is not set. Run `pnpm bootstrap` first.");
  process.exit(1);
}
const prod = process.argv.includes("--prod");

const colors = { db: "\x1b[36m", web: "\x1b[35m", rt: "\x1b[33m" };
const children = [];
function start(name, args) {
  const child = spawn("pnpm", args, { cwd: root, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
  const prefix = `${colors[name]}[${name}]\x1b[0m `;
  const pipe = (stream, out) => stream.on("data", (d) => d.toString().split("\n").filter(Boolean).forEach((l) => out.write(prefix + l + "\n")));
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on("exit", (code) => {
    console.log(`${prefix}exited with ${code}`);
    shutdown(code ?? 0);
  });
  children.push(child);
}
const portOpen = (port) => new Promise((res) => {
  const s = net.connect({ host: "127.0.0.1", port }, () => { s.end(); res(true); });
  s.on("error", () => res(false));
});

let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  for (const c of children) c.kill("SIGINT");
  setTimeout(() => process.exit(code), 1500);
}
process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

if (process.env.EMBEDDED_DB === "1") {
  const port = Number(new URL(process.env.DATABASE_URL).port || 5432);
  if (await portOpen(port)) console.log(`[db] port ${port} already in use — assuming the database is running.`);
  else {
    start("db", ["--filter", "@openfy/database", "db:dev"]);
    for (let i = 0; i < 60 && !(await portOpen(port)); i++) await new Promise((r) => setTimeout(r, 500));
  }
}
// Apply pending migrations (e.g. after `git pull`) before anything connects to the database.
const migrate = spawnSync("pnpm", ["--filter", "@openfy/database", "migrate:deploy"], { cwd: root, env: process.env, stdio: "inherit" });
if (migrate.status !== 0) console.warn("[db] couldn't apply migrations — run `pnpm db:migrate` and check DATABASE_URL.");
start("rt", ["--filter", "@openfy/realtime", prod ? "start" : "dev"]);
start("web", ["--filter", "@openfy/web", prod ? "start" : "dev"]);
