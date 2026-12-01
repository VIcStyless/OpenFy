// SPDX-License-Identifier: AGPL-3.0-only
// Playlist version history: after each change a snapshot of the playlist (title, description and
// entries in order) is stored, so any earlier version can be restored. The state before the
// first tracked change is kept as "Original version". At most 50 versions per playlist.
import "server-only";
import { prisma } from "@openfy/database";
import { notFound } from "../http";

const MAX_REVISIONS = 50;

interface Snapshot { title: string; description: string; entries: { t?: string; w?: string }[] }

async function snapshot(playlistId: string): Promise<Snapshot | null> {
  const p = await prisma.playlist.findUnique({
    where: { id: playlistId },
    select: { title: true, description: true, smartRules: true, tracks: { orderBy: { position: "asc" }, select: { trackId: true, worldTrackId: true } } },
  });
  if (!p || p.smartRules) return null; // smart playlists are generated from rules
  return { title: p.title, description: p.description, entries: p.tracks.map((e) => (e.trackId ? { t: e.trackId } : { w: e.worldTrackId! })) };
}

async function store(playlistId: string, byId: string | null, summary: string, snap: Snapshot) {
  await prisma.playlistRevision.create({ data: { playlistId, byId, summary: summary.slice(0, 200), snapshot: snap as object } });
  const old = await prisma.playlistRevision.findMany({ where: { playlistId }, orderBy: { createdAt: "desc" }, skip: MAX_REVISIONS, select: { id: true } });
  if (old.length) await prisma.playlistRevision.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
}

/**
 * Runs a change and records the resulting version. Before the first recorded change, the current
 * state is saved as the original version so the change can be undone.
 */
export async function withRevision<T>(playlistId: string, byId: string, summary: string | ((result: T) => string | null), change: () => Promise<T>): Promise<T> {
  if (!(await prisma.playlistRevision.count({ where: { playlistId } }))) {
    const before = await snapshot(playlistId);
    if (before) await store(playlistId, null, "Original version", before);
  }
  const result = await change();
  const text = typeof summary === "function" ? summary(result) : summary;
  const after = text ? await snapshot(playlistId) : null;
  if (text && after) await store(playlistId, byId, text, after);
  return result;
}

export async function listRevisions(playlistId: string) {
  const rows = await prisma.playlistRevision.findMany({
    where: { playlistId }, orderBy: { createdAt: "desc" }, take: MAX_REVISIONS,
    select: { id: true, summary: true, createdAt: true, snapshot: true, by: { select: { username: true, displayName: true } } },
  });
  return rows.map((r) => ({
    id: r.id, summary: r.summary, createdAt: r.createdAt.toISOString(), by: r.by,
    title: (r.snapshot as unknown as Snapshot).title, trackCount: (r.snapshot as unknown as Snapshot).entries.length,
  }));
}

/** Restores a version: same title, description and entries (songs removed from OpenFy are skipped). */
export async function restoreRevision(playlistId: string, revisionId: string, byId: string) {
  const rev = await prisma.playlistRevision.findFirst({ where: { id: revisionId, playlistId } });
  if (!rev) throw notFound("Version");
  const snap = rev.snapshot as unknown as Snapshot;
  const [tracks, world] = await Promise.all([
    prisma.track.findMany({ where: { id: { in: snap.entries.flatMap((e) => (e.t ? [e.t] : [])) } }, select: { id: true } }),
    prisma.worldTrack.findMany({ where: { id: { in: snap.entries.flatMap((e) => (e.w ? [e.w] : [])) } }, select: { id: true } }),
  ]);
  const okT = new Set(tracks.map((t) => t.id)), okW = new Set(world.map((w) => w.id));
  let pos = 0;
  const data = snap.entries
    .filter((e) => (e.t ? okT.has(e.t) : !!e.w && okW.has(e.w)))
    .map((e) => ({ playlistId, trackId: e.t ?? null, worldTrackId: e.w ?? null, position: (pos += 1024), addedById: byId }));
  const when = rev.createdAt.toISOString();
  await withRevision(playlistId, byId, `Restored the version from ${when.slice(0, 16).replace("T", " ")} UTC`, async () => {
    await prisma.$transaction([
      prisma.playlistTrack.deleteMany({ where: { playlistId } }),
      prisma.playlistTrack.createMany({ data }),
      prisma.playlist.update({ where: { id: playlistId }, data: { title: snap.title, description: snap.description, updatedAt: new Date() } }),
    ]);
  });
  return { restored: data.length, skipped: snap.entries.length - data.length };
}
