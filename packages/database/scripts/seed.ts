// SPDX-License-Identifier: AGPL-3.0-only
// Seeds OpenFy with the original demo catalog plus realistic demo activity.
//   pnpm db:seed            → seeds an empty database (no-op if already seeded)
//   pnpm db:seed --reset    → wipes ALL data first (development only!)

import { statSync } from "node:fs";
import { join } from "node:path";
import { CAMELOT, GENRES, MOODS, hashString, seededRandom, slugify } from "@openfy/shared";
import { PrismaClient, type Prisma } from "@prisma/client";
import { hashPassword } from "../src/password";
import { DEMO_CATALOG, estimateFeatures } from "./catalog";
import { generateDemoAudio } from "./generate-audio";
import { findDemoAudio, loadRootEnv, storageDir } from "./paths";

loadRootEnv();
const prisma = new PrismaClient();
const reset = process.argv.includes("--reset");
const isProd = process.env.NODE_ENV === "production";
const rnd = seededRandom(20261130);
const pick = <T>(arr: readonly T[]) => arr[Math.floor(rnd() * arr.length)]!;
const DAY = 86_400_000;

async function main() {
  if (reset) {
    if (isProd) throw new Error("Refusing to --reset in production.");
    console.log("Resetting database…");
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    if (tables.length) await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  } else if (await prisma.user.count()) {
    console.log("Database already seeded — skipping. Use `pnpm db:seed --reset` to start over (destroys data).");
    return;
  }

  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? (isProd ? null : "openfy-admin-2026");
  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? "openfy-demo-2026";
  if (!adminPassword) throw new Error("Set SEED_ADMIN_PASSWORD to seed a production database.");

  // ── Audio ─────────────────────────────────────────────
  generateDemoAudio((m) => console.log(m));

  // ── Taxonomy ──────────────────────────────────────────
  for (const g of GENRES) await prisma.genre.create({ data: g });
  for (const m of MOODS) await prisma.mood.create({ data: m });
  const genreBySlug = new Map((await prisma.genre.findMany()).map((g) => [g.slug, g.id]));

  // ── Users ─────────────────────────────────────────────
  const adminHash = await hashPassword(adminPassword);
  const demoHash = await hashPassword(demoPassword);
  const mkUser = (u: { email: string; username: string; displayName: string; role?: "USER" | "ARTIST" | "MODERATOR" | "ADMIN"; bio?: string; hash?: string; plan?: "FREE" | "PLUS" }) =>
    prisma.user.create({
      data: {
        email: u.email, username: u.username, displayName: u.displayName, role: u.role ?? "USER", bio: u.bio ?? "",
        passwordHash: u.hash ?? demoHash, avatarHue: hashString(u.username) % 360, plan: u.plan ?? "FREE",
        createdAt: new Date(Date.now() - (120 + rnd() * 200) * DAY),
      },
    });

  const admin = await mkUser({ email: "admin@openfy.local", username: "admin", displayName: "OpenFy Admin", role: "ADMIN", hash: adminHash, bio: "Keeping the lights on." });
  const curator = await mkUser({ email: "curators@openfy.local", username: "openfy", displayName: "OpenFy Editors", role: "MODERATOR", bio: "Hand-picked playlists from the OpenFy team." });
  const demo = await mkUser({ email: "demo@openfy.local", username: "demo", displayName: "Alex Rivera", bio: "Synths at night, lo-fi in the morning.", plan: "PLUS" });
  const community = await Promise.all(
    [
      ["lucia", "Lucía M.", "Coffee, code and chillhop ☕"],
      ["kenji", "Kenji T.", "Ambient collector. Field recordings."],
      ["sam_dnb", "Sam Okafor", "174 or nothing."],
      ["noor", "Noor Haddad", "Deep house evangelist."],
      ["mateo", "Mateo Silva", "Retro synth nerd."],
      ["ines", "Inés Duarte", "Study playlists for every mood."],
      ["finn", "Finn Larsen", "Running club DJ."],
    ].map(([username, displayName, bio]) => mkUser({ email: `${username}@openfy.local`, username: username!, displayName: displayName!, bio })),
  );
  const mirelaUser = await mkUser({ email: "mirela@openfy.local", username: "mirelasol", displayName: "Mirela Sol", role: "ARTIST", bio: "Official account." });

  // ── Catalog ───────────────────────────────────────────
  const tracks: { id: string; genre: string; artistId: string; durationMs: number; moods: string[] }[] = [];
  const artistIds: string[] = [];
  const albumIds: string[] = [];
  let seed = 1000;
  for (const a of DEMO_CATALOG) {
    const artist = await prisma.artist.create({
      data: { name: a.name, slug: slugify(a.name), bio: a.bio, hue: a.hue, verified: a.verified, country: a.country, userId: a.name === "Mirela Sol" ? mirelaUser.id : null },
    });
    artistIds.push(artist.id);
    for (const al of a.albums) {
      const album = await prisma.album.create({
        data: {
          title: al.title, slug: slugify(`${a.name}-${al.title}`), artistId: artist.id, type: al.type, label: al.label, description: al.description,
          releaseDate: new Date(Date.UTC(al.year, al.month - 1, 1 + Math.floor(rnd() * 27))), hue: (a.hue + Math.floor(rnd() * 60)) % 360,
        },
      });
      albumIds.push(album.id);
      for (const [i, tr] of al.tracks.entries()) {
        seed += 17;
        const file = findDemoAudio(a.name, tr.title);
        if (!file) throw new Error(`Missing demo audio for ${tr.title}`);
        const bars = Math.max(16, Math.round((tr.seconds * tr.bpm) / 240));
        const durationMs = Math.round((bars * (240 / tr.bpm) + 2.5) * 1000);
        const keyName = `${tr.key} ${tr.minor ? "minor" : "major"}`;
        const f = estimateFeatures(tr, (hashString(tr.title) % 1000) / 1000);
        const track = await prisma.track.create({
          data: {
            title: tr.title, artistId: artist.id, albumId: album.id, trackNumber: i + 1, durationMs, bpm: tr.bpm,
            musicalKey: keyName, camelotKey: CAMELOT[keyName] ?? null, ...f,
            genreId: genreBySlug.get(tr.style) ?? null, moods: { connect: tr.moods.map((slug) => ({ slug })) },
            audioKey: file.key, audioMime: file.ext === "mp3" ? "audio/mpeg" : "audio/wav",
            audioSize: statSync(join(storageDir(), file.key)).size, bitrateKbps: file.ext === "mp3" ? 160 : 1411, sampleRate: 44100,
            license: "CC0", licenseHolder: "OpenFy contributors (generated demo)", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
            attribution: "Synthesized by OpenFy's demo generator. Fictional artist.", releaseDate: album.releaseDate, status: "PUBLISHED",
            uploadedById: admin.id,
          },
        });
        tracks.push({ id: track.id, genre: tr.style, artistId: artist.id, durationMs, moods: tr.moods });
      }
    }
  }
  console.log(`Catalog: ${artistIds.length} artists, ${albumIds.length} releases, ${tracks.length} tracks`);

  // ── Listening history ─────────────────────────────────
  const tastes: Record<string, string[]> = {
    demo: ["synthwave", "lofi", "downtempo", "house"], lucia: ["chillhop", "lofi"], kenji: ["ambient", "downtempo"], sam_dnb: ["drum-and-bass", "techno"],
    noor: ["house", "techno"], mateo: ["synthwave", "house"], ines: ["lofi", "ambient", "chillhop"], finn: ["drum-and-bass", "house", "synthwave"],
    openfy: GENRES.map((g) => g.slug), admin: ["ambient"], mirelasol: ["lofi"],
  };
  const listeners = [demo, ...community, curator];
  const playCounts = new Map<string, number>();
  const now = Date.now();
  for (const u of listeners) {
    const prefs = tastes[u.username] ?? [];
    const n = u.id === demo.id ? 900 : 120 + Math.floor(rnd() * 260);
    const rows: Prisma.PlayEventCreateManyInput[] = [];
    const nightOwl = u.username === "mateo" || u.username === "demo";
    for (let i = 0; i < n; i++) {
      const pool = rnd() < 0.8 && prefs.length ? tracks.filter((t) => prefs.includes(t.genre)) : tracks;
      const t = pick(pool);
      const daysAgo = Math.pow(rnd(), 1.6) * 200;
      const hour = nightOwl ? (rnd() < 0.6 ? 20 + Math.floor(rnd() * 6) : Math.floor(rnd() * 24)) % 24 : 7 + Math.floor(rnd() * 15);
      const at = new Date(now - daysAgo * DAY);
      at.setUTCHours(hour, Math.floor(rnd() * 60));
      if (at.getTime() > now) at.setTime(now - rnd() * DAY);
      const skipped = rnd() < 0.08;
      const completed = !skipped && rnd() < 0.85;
      rows.push({ userId: u.id, trackId: t.id, playedAt: at, msPlayed: skipped ? 8000 + Math.floor(rnd() * 20000) : completed ? t.durationMs : Math.floor(t.durationMs * (0.4 + rnd() * 0.5)), completed, skipped, source: pick(["album", "playlist", "radio", "search", "discover"]) });
      playCounts.set(t.id, (playCounts.get(t.id) ?? 0) + 1);
    }
    await prisma.playEvent.createMany({ data: rows });
  }
  for (const [id, c] of playCounts) await prisma.track.update({ where: { id }, data: { playCount: c * 37 + Math.floor(rnd() * 400) } });

  // ── Likes, saves, follows ─────────────────────────────
  for (const u of listeners) {
    const prefs = tastes[u.username] ?? [];
    const liked = tracks.filter((t) => prefs.includes(t.genre) && rnd() < 0.55);
    if (liked.length) await prisma.likedTrack.createMany({ data: liked.map((t) => ({ userId: u.id, trackId: t.id, createdAt: new Date(now - rnd() * 90 * DAY) })), skipDuplicates: true });
    const followArtists = [...new Set(liked.map((t) => t.artistId))];
    if (followArtists.length) await prisma.followArtist.createMany({ data: followArtists.map((artistId) => ({ userId: u.id, artistId })), skipDuplicates: true });
    const albums = albumIds.filter(() => rnd() < 0.3);
    if (albums.length) await prisma.savedAlbum.createMany({ data: albums.map((albumId) => ({ userId: u.id, albumId })), skipDuplicates: true });
  }
  const follows: Prisma.FollowCreateManyInput[] = [];
  for (const a of [demo, ...community]) for (const b of [demo, ...community, curator]) if (a.id !== b.id && rnd() < 0.45) follows.push({ followerId: a.id, followingId: b.id });
  for (const c of community.slice(0, 5)) follows.push({ followerId: demo.id, followingId: c.id });
  await prisma.follow.createMany({ data: follows, skipDuplicates: true });

  // ── Playlists ─────────────────────────────────────────
  const byGenre = (...g: string[]) => tracks.filter((t) => g.includes(t.genre));
  const byMood = (...m: string[]) => tracks.filter((t) => t.moods.some((x) => m.includes(x)));
  const mkPlaylist = async (owner: { id: string }, title: string, description: string, list: typeof tracks, opts: Partial<{ isPublic: boolean; isCollaborative: boolean; smartRules: Prisma.InputJsonValue }> = {}) =>
    prisma.playlist.create({
      data: {
        ownerId: owner.id, title, description, hue: hashString(title) % 360, isPublic: opts.isPublic ?? true, isCollaborative: opts.isCollaborative ?? false,
        smartRules: opts.smartRules,
        tracks: opts.smartRules ? undefined : { create: list.map((t, i) => ({ trackId: t.id, position: (i + 1) * 1024, addedById: owner.id })) },
      },
    });
  const editorial = [
    await mkPlaylist(curator, "Focus Flow", "Steady, wordless music to keep you in the zone.", byMood("focus")),
    await mkPlaylist(curator, "Night Drive", "Neon, chrome and empty highways.", byMood("night")),
    await mkPlaylist(curator, "Sunday Slow", "Soft beats for slow mornings.", byGenre("lofi", "chillhop", "ambient")),
    await mkPlaylist(curator, "Peak Hour", "High-energy house, techno and DnB.", byGenre("house", "techno", "drum-and-bass")),
    await mkPlaylist(curator, "Dream State", "Float away.", byMood("dreamy")),
  ];
  await mkPlaylist(demo, "My Synth Diary", "Late night favourites.", byGenre("synthwave", "downtempo").slice(0, 7));
  await mkPlaylist(demo, "Run Club", "Fast, focused, forward.", byMood("workout", "energetic"), { isCollaborative: true });
  await mkPlaylist(demo, "Fast & Bright", "Smart playlist: energetic tracks above 115 BPM.", [], {
    smartRules: { match: "all", rules: [{ field: "energy", op: "gte", value: 0.6 }, { field: "bpm", op: "gte", value: 115 }], limit: 50, sort: "energy" },
  });
  await mkPlaylist(community[0]!, "Coding Café", "Lo-fi & chillhop for deep work.", byGenre("lofi", "chillhop"));
  await mkPlaylist(community[1]!, "Slow Light", "Ambient for long evenings.", byGenre("ambient"));
  await mkPlaylist(community[3]!, "Sunset Terrace", "Warm house grooves.", byGenre("house"));
  for (const p of editorial.slice(0, 3)) await prisma.savedPlaylist.create({ data: { userId: demo.id, playlistId: p.id } });

  // ── Battles, rooms, notifications, reports ────────────
  const battlePairs: [string, number, number][] = [["Best night drive anthem", 0, 4], ["Ultimate study beat", 5, 7], ["Dance floor finisher", 18, 22]];
  for (const [title, a, b] of battlePairs) {
    const battle = await prisma.battle.create({ data: { title, trackAId: tracks[a]!.id, trackBId: tracks[b]!.id, createdById: pick(community).id, endsAt: new Date(now + (2 + rnd() * 5) * DAY) } });
    const voters = [...community, curator].filter(() => rnd() < 0.8);
    await prisma.battleVote.createMany({ data: voters.map((v) => ({ battleId: battle.id, userId: v.id, choice: rnd() < 0.55 ? "A" : "B" })) });
  }
  await prisma.room.create({ data: { code: "LOFI42", name: "Lo-fi Study Hall", hostId: community[0]!.id, isPublic: true } });
  await prisma.notification.createMany({
    data: [
      { userId: demo.id, type: "follow", data: { username: "lucia", displayName: "Lucía M." }, createdAt: new Date(now - 2 * 3600_000) },
      { userId: demo.id, type: "release", data: { artist: "Neon Tidal", title: "Velvet Overdrive" }, createdAt: new Date(now - 26 * 3600_000) },
      { userId: demo.id, type: "battle", data: { title: "Best night drive anthem" }, createdAt: new Date(now - 50 * 3600_000), readAt: new Date() },
    ],
  });
  await prisma.report.createMany({
    data: [
      { reporterId: community[2]!.id, targetType: "playlist", targetId: editorial[3]!.id, reason: "spam", details: "Example report for the moderation queue (demo data)." },
      { reporterId: community[4]!.id, targetType: "track", targetId: tracks[3]!.id, reason: "copyright", details: "Demo: claims this melody resembles their work. Please review." },
    ],
  });
  await prisma.auditLog.create({ data: { actorId: admin.id, action: "seed", target: "database", meta: { tracks: tracks.length } } });

  console.log("\nSeed complete. Demo accounts (development only — change or remove in production):");
  console.log(`  listener  demo@openfy.local   / ${demoPassword}`);
  console.log(`  admin     admin@openfy.local  / ${process.env.SEED_ADMIN_PASSWORD ? "(from SEED_ADMIN_PASSWORD)" : adminPassword}`);
  console.log(`  artist    mirela@openfy.local / ${demoPassword}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
