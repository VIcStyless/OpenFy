// SPDX-License-Identifier: AGPL-3.0-only
// Zero-setup development database: an embedded PostgreSQL (PGlite, WASM) exposed over the
// standard Postgres wire protocol, so Prisma connects to it exactly like a real server.
// Production and staging should use a real PostgreSQL server (see docs/SELF_HOSTING.md).

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { loadRootEnv, repoRoot } from "./paths";

loadRootEnv();
const url = new URL(process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54329/postgres");
if (!["127.0.0.1", "localhost"].includes(url.hostname)) {
  console.error(`DATABASE_URL points at ${url.hostname}; the embedded dev database only serves localhost. Use your real server instead.`);
  process.exit(1);
}
const dataDir = process.env.OPENFY_PGLITE_DIR || join(repoRoot, ".data", "pglite");
mkdirSync(dataDir, { recursive: true });

const db = await PGlite.create(dataDir);
const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: Number(url.port || 5432), maxConnections: 20 });
await server.start();
console.log(`[openfy-db] embedded PostgreSQL ready on 127.0.0.1:${url.port || 5432} (data: ${dataDir})`);

const stop = async () => {
  await server.stop();
  await db.close();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
