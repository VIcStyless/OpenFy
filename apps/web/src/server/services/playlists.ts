// SPDX-License-Identifier: AGPL-3.0-only
import "server-only";
import { prisma } from "@openfy/database";
import type { PlaylistDTO, SmartPlaylistRules } from "@openfy/shared";
import { hashString } from "@openfy/shared";
import { playlistInclude, toPlaylist, toTrack, likedSet, trackInclude, tracksByIds } from "../dto";
import { forbidden, notFound } from "../http";
import { resolveSmart } from "./recs";

export async function loadPlaylistForView(id: string, viewerId: string | null) {
  const p = await prisma.playlist.findUnique({ where: { id }, include: playlistInclude });
  if (!p) throw notFound("Playlist");
  if (!p.isPublic && p.ownerId !== viewerId) throw notFound("Playlist"); // don't leak existence
  return p;
}

export async function loadPlaylistForEdit(id: string, userId: string, { metadata = false } = {}) {
  const p = await prisma.playlist.findUnique({ where: { id } });
  if (!p) throw notFound("Playlist");
  const isOwner = p.ownerId === userId;
  if (!isOwner && !(p.isPublic && p.isCollaborative && !metadata)) {
    if (!p.isPublic && !isOwner) throw notFound("Playlist");
    throw forbidden("Only the owner can change this playlist");
  }
  return p;
}

export async function playlistDetail(id: string, viewerId: string | null): Promise<PlaylistDTO> {
  const p = await loadPlaylistForView(id, viewerId);
  const dto = toPlaylist(p, viewerId ?? undefined);
  if (p.smartRules) {
    const ids = await resolveSmart(p.smartRules as unknown as SmartPlaylistRules, p.ownerId, hashString(p.id));
    const tracks = await tracksByIds(ids, viewerId ?? undefined);
    return {
      ...dto, trackCount: tracks.length, durationMs: tracks.reduce((s, t) => s + t.durationMs, 0),
      tracks: tracks.map((t) => ({ ...t, entryId: `smart-${t.id}`, addedAt: p.updatedAt.toISOString() })),
      saved: viewerId ? !!(await prisma.savedPlaylist.findUnique({ where: { userId_playlistId: { userId: viewerId, playlistId: id } } })) : undefined,
    };
  }
  const entries = await prisma.playlistTrack.findMany({
    where: { playlistId: id, track: { status: "PUBLISHED" } },
    orderBy: { position: "asc" },
    include: { track: { include: trackInclude } },
  });
  const liked = await likedSet(viewerId ?? undefined, entries.map((e) => e.trackId));
  return {
    ...dto,
    tracks: entries.map((e) => ({ ...toTrack(e.track, liked), entryId: e.id, addedAt: e.addedAt.toISOString() })),
    saved: viewerId ? !!(await prisma.savedPlaylist.findUnique({ where: { userId_playlistId: { userId: viewerId, playlistId: id } } })) : undefined,
  };
}

export async function appendTracks(playlistId: string, trackIds: string[], userId: string) {
  const valid = await prisma.track.findMany({ where: { id: { in: trackIds }, status: "PUBLISHED" }, select: { id: true } });
  const ok = new Set(valid.map((v) => v.id));
  const last = await prisma.playlistTrack.findFirst({ where: { playlistId }, orderBy: { position: "desc" }, select: { position: true } });
  let pos = last?.position ?? 0;
  const data = trackIds.filter((id) => ok.has(id)).map((trackId) => ({ playlistId, trackId, position: (pos += 1024), addedById: userId }));
  if (data.length) await prisma.playlistTrack.createMany({ data });
  await prisma.playlist.update({ where: { id: playlistId }, data: { updatedAt: new Date() } });
  return data.length;
}

/** Moves an entry to a new index using fractional positions (no full renumbering needed). */
export async function moveEntry(playlistId: string, entryId: string, toIndex: number) {
  const entries = await prisma.playlistTrack.findMany({ where: { playlistId }, orderBy: { position: "asc" }, select: { id: true, position: true } });
  const from = entries.findIndex((e) => e.id === entryId);
  if (from < 0) throw notFound("Playlist entry");
  const [moving] = entries.splice(from, 1);
  const idx = Math.max(0, Math.min(toIndex, entries.length));
  const before = entries[idx - 1]?.position, after = entries[idx]?.position;
  let position: number;
  if (before == null && after == null) position = 1024;
  else if (before == null) position = after! - 1024;
  else if (after == null) position = before + 1024;
  else position = (before + after) / 2;
  if (before != null && after != null && after - before < 1e-6) {
    // Precision exhausted: renumber.
    entries.splice(idx, 0, moving!);
    await prisma.$transaction(entries.map((e, i) => prisma.playlistTrack.update({ where: { id: e.id }, data: { position: (i + 1) * 1024 } })));
  } else {
    await prisma.playlistTrack.update({ where: { id: entryId }, data: { position } });
  }
  await prisma.playlist.update({ where: { id: playlistId }, data: { updatedAt: new Date() } });
}
