// SPDX-License-Identifier: AGPL-3.0-only
// Production database tasks.
//
//   pnpm --filter @openfy/database prod:init
//     Idempotent first-boot setup for a production instance without demo content: creates the
//     genre/mood taxonomy, and an administrator from ADMIN_EMAIL / ADMIN_USERNAME / ADMIN_PASSWORD
//     when the database has none. Never modifies existing users.
//
//   pnpm --filter @openfy/database prod:remove-demo            → dry run: prints what would go
//   pnpm --filter @openfy/database prod:remove-demo -- --confirm
//     Removes the demo content created by `pnpm db:seed` from a live instance: the synthetic demo
//     catalog (tracks whose audio lives under audio/demo/, plus artists and albums left empty),
//     and every seeded *@openfy.local account except the administrator, which is kept so the
//     instance stays manageable. With ADMIN_EMAIL / ADMIN_USERNAME / ADMIN_PASSWORD set, the
//     administrator's sign-in details are replaced too. Irreversible: back up first.
//
//   pnpm --filter @openfy/database prod:remove-test-data            → dry run
//   pnpm --filter @openfy/database prod:remove-test-data -- --confirm
//     Removes what the browser tests leave behind when run against a live instance
//     (E2E_BASE_URL): accounts registered by e2e/account.spec.ts (e2e_<id>@example.com, never
//     administrators — deleting an account removes its playlists, likes and votes) and battles
//     created by e2e/world-social.spec.ts (titled "World battle <id>"). Irreversible: back up first.

import { rmSync } from "node:fs";
import { join } from "node:path";
import { GENRES, MOODS, hashString } from "@openfy/shared";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/password";
import { loadRootEnv, storageDir } from "./paths";

loadRootEnv();
const prisma = new PrismaClient();
const cmd = process.argv[2];
const confirm = process.argv.includes("--confirm");

function adminFromEnv() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const username = process.env.ADMIN_USERNAME?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !username || !password) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("ADMIN_EMAIL is not a valid email address");
  if (!/^[a-z0-9_]{3,30}$/i.test(username)) throw new Error("ADMIN_USERNAME must be 3–30 letters, digits or _");
  if (password.length < 12) throw new Error("ADMIN_PASSWORD must be at least 12 characters");
  return { email, username, password };
}

async function taxonomy() {
  for (const g of GENRES) await prisma.genre.upsert({ where: { slug: g.slug }, create: g, update: {} });
  for (const m of MOODS) await prisma.mood.upsert({ where: { slug: m.slug }, create: m, update: {} });
}

async function init() {
  await taxonomy();
  if (await prisma.user.count({ where: { role: "ADMIN" } })) {
    console.log("prod:init — taxonomy ready; an administrator already exists.");
    return;
  }
  const a = adminFromEnv();
  if (!a) {
    console.log("prod:init — no administrator yet. Set ADMIN_EMAIL, ADMIN_USERNAME and ADMIN_PASSWORD to create one.");
    return;
  }
  await prisma.user.create({
    data: { email: a.email, username: a.username, displayName: "OpenFy", role: "ADMIN", passwordHash: await hashPassword(a.password), avatarHue: hashString(a.username) % 360 },
  });
  console.log(`prod:init — created administrator @${a.username}.`);
}

async function removeDemo() {
  const demoTracks = await prisma.track.findMany({ where: { audioKey: { startsWith: "audio/demo/" } }, select: { id: true } });
  const demoUsers = await prisma.user.findMany({ where: { email: { endsWith: "@openfy.local" }, role: { not: "ADMIN" } }, select: { id: true, username: true } });
  const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: { id: true, username: true, email: true } });
  const otherUsers = await prisma.user.count({ where: { NOT: { email: { endsWith: "@openfy.local" } } } });
  const otherTracks = await prisma.track.count({ where: { NOT: { audioKey: { startsWith: "audio/demo/" } } } });
  console.log(`Demo tracks: ${demoTracks.length}`);
  console.log(`Seeded accounts to delete: ${demoUsers.length} (${demoUsers.map((u) => u.username).join(", ")})`);
  console.log(`Administrators kept: ${admins.map((u) => `@${u.username}`).join(", ") || "none"}`);
  console.log(`Untouched: ${otherUsers} other accounts, ${otherTracks} uploaded tracks`);
  if (!confirm) {
    console.log("\nDry run. Re-run with --confirm to delete.");
    return;
  }
  const newAdmin = adminFromEnv();
  await prisma.$transaction(async (tx) => {
    await tx.track.deleteMany({ where: { id: { in: demoTracks.map((t) => t.id) } } });
    await tx.user.deleteMany({ where: { id: { in: demoUsers.map((u) => u.id) } } });
    await tx.album.deleteMany({ where: { tracks: { none: {} } } });
    await tx.artist.deleteMany({ where: { tracks: { none: {} }, albums: { none: {} } } });
    if (newAdmin && admins[0]) {
      await tx.session.deleteMany({ where: { userId: admins[0].id } });
      await tx.user.update({
        where: { id: admins[0].id },
        data: { email: newAdmin.email, username: newAdmin.username, displayName: "OpenFy", bio: "", passwordHash: await hashPassword(newAdmin.password) },
      });
    }
  }, { timeout: 120_000 });
  rmSync(join(storageDir(), "audio", "demo"), { recursive: true, force: true });
  console.log(`\nRemoved the demo content.${newAdmin ? ` Administrator is now @${newAdmin.username}; its old sessions were signed out.` : ""}`);
}

async function removeTestData() {
  const users = (await prisma.user.findMany({ where: { email: { startsWith: "e2e_", endsWith: "@example.com" }, role: { not: "ADMIN" } }, select: { id: true, username: true, email: true } }))
    .filter((u) => /^e2e_[a-z0-9]+@example\.com$/.test(u.email));
  const battles = (await prisma.battle.findMany({ where: { title: { startsWith: "World battle " } }, select: { id: true, title: true } }))
    .filter((b) => /^World battle [a-z0-9]+$/.test(b.title));
  console.log(`Test accounts: ${users.length} (${users.map((u) => `@${u.username}`).join(", ")})`);
  console.log(`Test battles: ${battles.length} (${battles.map((b) => `"${b.title}"`).join(", ")})`);
  if (!confirm) {
    console.log("\nDry run. Re-run with --confirm to delete.");
    return;
  }
  await prisma.$transaction([
    prisma.battle.deleteMany({ where: { id: { in: battles.map((b) => b.id) } } }),
    prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } }),
  ]);
  console.log("\nRemoved the test data.");
}

const main = cmd === "init" ? init : cmd === "remove-demo" ? removeDemo : cmd === "remove-test-data" ? removeTestData : null;
if (!main) {
  console.error("Usage: production.ts init | remove-demo [--confirm] | remove-test-data [--confirm]");
  process.exit(2);
}
main()
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
