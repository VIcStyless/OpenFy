// SPDX-License-Identifier: AGPL-3.0-only
// Database rows → public API DTOs.
import "server-only";
import { prisma, type Prisma } from "@openfy/database";
import type { AlbumDTO, ArtistDTO, LicenseCode, PlaylistDTO, PublicUserDTO, TrackDTO } from "@openfy/shared";

export const trackInclude = {
  artist: { select: { id: true, slug: true, name: true } },
  album: { select: { id: true, slug: true, title: true, coverUrl: true, hue: true } },
  genre: { select: { slug: true, name: true } },
  moods: { select: { slug: true } },
} satisfies Prisma.TrackInclude;

export type TrackRow = Prisma.TrackGetPayload<{ include: typeof trackInclude }>;

/** Only published tracks are visible in the public catalog. */
export const PUBLISHED = { status: "PUBLISHED" } as const satisfies Prisma.TrackWhereInput;

export const albumCover = (a: { id: string; coverUrl: string | null; hue: number }) => a.coverUrl ?? `/api/v1/art/album/${a.id}?hue=${a.hue}`;
export const artistImage = (a: { id: string; imageUrl: string | null; hue: number }) => a.imageUrl ?? `/api/v1/art/artist/${a.id}?hue=${a.hue}`;
export const userAvatar = (u: { username: string; avatarHue: number }) => `/api/v1/art/user/${encodeURIComponent(u.username)}?hue=${u.avatarHue}`;
export const playlistCover = (p: { id: string; hue: number; title: string; coverUrl?: string | null }) =>
  p.coverUrl ?? `/api/v1/art/playlist/${p.id}?hue=${p.hue}&label=${encodeURIComponent(p.title)}`;

export function toTrack(t: TrackRow, liked?: Set<string>): TrackDTO {
  return {
    id: t.id,
    title: t.title,
    durationMs: t.durationMs,
    bpm: t.bpm,
    camelotKey: t.camelotKey,
    musicalKey: t.musicalKey,
    energy: t.energy,
    valence: t.valence,
    danceability: t.danceability,
    acousticness: t.acousticness,
    explicit: t.explicit,
    coverUrl: t.coverUrl ?? (t.album ? albumCover(t.album) : `/api/v1/art/album/${t.id}`),
    streamUrl: `/api/v1/tracks/${t.id}/stream`,
    artist: t.artist,
    album: t.album ? { id: t.album.id, slug: t.album.slug, title: t.album.title } : null,
    trackNumber: t.trackNumber,
    genre: t.genre,
    moods: t.moods.map((m) => m.slug),
    license: t.license as LicenseCode,
    licenseHolder: t.licenseHolder,
    licenseUrl: t.licenseUrl,
    attribution: t.attribution,
    releaseDate: t.releaseDate.toISOString(),
    playCount: t.playCount,
    liked: liked ? liked.has(t.id) : undefined,
    status: t.status,
  };
}

export async function likedSet(userId: string | undefined, trackIds: string[]): Promise<Set<string> | undefined> {
  if (!userId || !trackIds.length) return userId ? new Set() : undefined;
  const rows = await prisma.likedTrack.findMany({ where: { userId, trackId: { in: trackIds } }, select: { trackId: true } });
  return new Set(rows.map((r) => r.trackId));
}

/** Loads tracks by id preserving the given order. */
export async function tracksByIds(ids: string[], userId?: string, opts: { publishedOnly?: boolean } = { publishedOnly: true }): Promise<TrackDTO[]> {
  if (!ids.length) return [];
  const rows = await prisma.track.findMany({ where: { id: { in: ids }, ...(opts.publishedOnly ? PUBLISHED : {}) }, include: trackInclude });
  const liked = await likedSet(userId, ids);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is TrackRow => !!r).map((r) => toTrack(r, liked));
}

export async function toTracks(rows: TrackRow[], userId?: string) {
  const liked = await likedSet(userId, rows.map((r) => r.id));
  return rows.map((r) => toTrack(r, liked));
}

export const albumInclude = {
  artist: { select: { id: true, slug: true, name: true } },
  tracks: { where: PUBLISHED, select: { durationMs: true } },
} satisfies Prisma.AlbumInclude;

export function toAlbum(a: Prisma.AlbumGetPayload<{ include: typeof albumInclude }>): AlbumDTO {
  return {
    id: a.id, slug: a.slug, title: a.title, type: a.type, releaseDate: a.releaseDate.toISOString(), coverUrl: albumCover(a),
    label: a.label, description: a.description, artist: a.artist, trackCount: a.tracks.length, durationMs: a.tracks.reduce((s, t) => s + t.durationMs, 0),
  };
}

export const artistInclude = {
  _count: { select: { followers: true } },
  tracks: { where: PUBLISHED, select: { genre: { select: { slug: true } }, playCount: true } },
} satisfies Prisma.ArtistInclude;

export function toArtist(a: Prisma.ArtistGetPayload<{ include: typeof artistInclude }>): ArtistDTO {
  const genres = [...new Set(a.tracks.map((t) => t.genre?.slug).filter((g): g is string => !!g))];
  return {
    id: a.id, slug: a.slug, name: a.name, bio: a.bio, imageUrl: artistImage(a), verified: a.verified, country: a.country,
    followers: a._count.followers, monthlyListeners: Math.round(a.tracks.reduce((s, t) => s + t.playCount, 0) / 3), genres,
  };
}

export function toPublicUser(u: { id: string; username: string; displayName: string; bio: string; avatarHue: number; role: string; plan: string; createdAt: Date; isPublic: boolean }): PublicUserDTO {
  return {
    id: u.id, username: u.username, displayName: u.displayName, bio: u.bio, avatarUrl: userAvatar(u), role: u.role as PublicUserDTO["role"],
    plan: u.plan as PublicUserDTO["plan"], createdAt: u.createdAt.toISOString(), isPublic: u.isPublic,
  };
}

export const playlistInclude = {
  owner: { select: { id: true, username: true, displayName: true } },
  tracks: { select: { track: { select: { durationMs: true, status: true } }, worldTrack: { select: { durationMs: true } } } },
} satisfies Prisma.PlaylistInclude;

export function toPlaylist(p: Prisma.PlaylistGetPayload<{ include: typeof playlistInclude }>, viewerId?: string): PlaylistDTO {
  const visible = p.tracks
    .map((t) => (t.track ? (t.track.status === "PUBLISHED" ? t.track : null) : t.worldTrack))
    .filter((t): t is { durationMs: number } => !!t);
  return {
    id: p.id, title: p.title, description: p.description, isPublic: p.isPublic, isCollaborative: p.isCollaborative, isSmart: p.smartRules != null,
    coverUrl: playlistCover(p), owner: p.owner, trackCount: visible.length, durationMs: visible.reduce((s, t) => s + t.durationMs, 0),
    updatedAt: p.updatedAt.toISOString(), createdAt: p.createdAt.toISOString(),
    canEdit: viewerId ? p.ownerId === viewerId || p.isCollaborative : false,
    smartRules: (p.smartRules as PlaylistDTO["smartRules"]) ?? null,
    folder: p.folder ?? null,
  };
}
