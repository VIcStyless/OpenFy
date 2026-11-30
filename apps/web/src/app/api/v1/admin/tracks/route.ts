// SPDX-License-Identifier: AGPL-3.0-only
// Track listing for staff, and audio upload (staff or artists — artists only for their own profile,
// always as a draft pending review).
import { randomBytes } from "node:crypto";
import { prisma, type Prisma } from "@openfy/database";
import { CAMELOT, can, trackMetaSchema } from "@openfy/shared";
import { parseBuffer } from "music-metadata";
import { toTracks, trackInclude } from "@/server/dto";
import { env } from "@/server/env";
import { ApiError, badRequest, forbidden, paging, route } from "@/server/http";
import { audit } from "@/server/log";
import { invalidateFeatures } from "@/server/services/features";
import { sniffAudio } from "@/server/sniff";
import { storage } from "@/server/storage";

export const GET = route({ auth: "required" }, async ({ req, user }) => {
  const staff = can(user.role, "catalog:write") || can(user.role, "uploads:review");
  if (!staff && !can(user.role, "uploads:create")) throw forbidden();
  const { limit, offset, next } = paging(req, 100, 25);
  const sp = req.nextUrl.searchParams;
  const where: Prisma.TrackWhereInput = staff ? {} : { uploadedById: user.id };
  if (sp.get("q")) where.OR = [{ title: { contains: sp.get("q")!, mode: "insensitive" } }, { artist: { name: { contains: sp.get("q")!, mode: "insensitive" } } }];
  if (sp.get("status")) where.status = sp.get("status") as "DRAFT" | "PUBLISHED" | "TAKEDOWN";
  const [rows, total] = await Promise.all([
    prisma.track.findMany({ where, include: trackInclude, orderBy: { createdAt: "desc" }, skip: offset, take: limit + 1 }),
    prisma.track.count({ where }),
  ]);
  const items = await toTracks(rows.slice(0, limit));
  return { total, items: items.map((t, i) => ({ ...t, audioSize: rows[i]!.audioSize, audioMime: rows[i]!.audioMime, isrc: rows[i]!.isrc })), nextCursor: next(rows.length) };
});

export const POST = route({ auth: "required", sessionOnly: true, limit: { name: "upload", max: 30, windowSec: 3600 } }, async ({ req, user }) => {
  const staff = can(user.role, "catalog:write");
  if (!staff && !can(user.role, "uploads:create")) throw forbidden();
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > env.maxUploadBytes + 1024 * 1024) throw new ApiError(413, `File too large (max ${Math.round(env.maxUploadBytes / 1048576)} MB)`, "too_large");

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Attach an audio file in the 'file' field");
  if (file.size > env.maxUploadBytes) throw new ApiError(413, `File too large (max ${Math.round(env.maxUploadBytes / 1048576)} MB)`, "too_large");
  const meta = trackMetaSchema.parse(JSON.parse(String(form.get("meta") ?? "{}")));

  // Artists may only upload to their own artist profile.
  if (!staff) {
    const own = await prisma.artist.findUnique({ where: { userId: user.id } });
    if (!own || own.id !== meta.artistId) throw forbidden("Artists can only upload to their own artist profile");
  }
  const artist = await prisma.artist.findUnique({ where: { id: meta.artistId } });
  if (!artist) throw badRequest("Unknown artist");
  if (meta.albumId && !(await prisma.album.findFirst({ where: { id: meta.albumId, artistId: artist.id } }))) throw badRequest("Album doesn't belong to this artist");

  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniffAudio(buf);
  if (!kind) throw new ApiError(415, "Unsupported or unrecognised audio file. Use MP3, WAV, FLAC, OGG, AAC or M4A.", "unsupported_media");
  let parsed;
  try {
    parsed = await parseBuffer(new Uint8Array(buf), { mimeType: kind.mime, size: buf.length }, { duration: true, skipCovers: true });
  } catch {
    throw new ApiError(422, "The audio file appears to be corrupted.", "corrupt_media");
  }
  const durationMs = Math.round((parsed.format.duration ?? 0) * 1000);
  if (durationMs < 1000) throw new ApiError(422, "Couldn't determine the track duration.", "corrupt_media");

  const key = `audio/u/${new Date().toISOString().slice(0, 7)}/${randomBytes(16).toString("hex")}.${kind.ext}`;
  await storage().put(key, buf, kind.mime);
  const genre = meta.genreSlug ? await prisma.genre.findUnique({ where: { slug: meta.genreSlug } }) : null;
  try {
    const track = await prisma.track.create({
      data: {
        title: meta.title, artistId: artist.id, albumId: meta.albumId ?? null, trackNumber: meta.trackNumber, durationMs,
        bpm: meta.bpm ?? null, musicalKey: meta.musicalKey ?? null, camelotKey: meta.musicalKey ? (CAMELOT[meta.musicalKey] ?? null) : null,
        energy: meta.energy ?? null, valence: meta.valence ?? null, danceability: meta.danceability ?? null,
        genreId: genre?.id ?? null, moods: { connect: meta.moodSlugs.map((slug) => ({ slug })) }, explicit: meta.explicit,
        audioKey: key, audioMime: kind.mime, audioSize: buf.length,
        bitrateKbps: parsed.format.bitrate ? Math.round(parsed.format.bitrate / 1000) : null, sampleRate: parsed.format.sampleRate ?? null,
        license: meta.license as "CC0", licenseHolder: meta.licenseHolder, licenseUrl: meta.licenseUrl ?? null, attribution: meta.attribution,
        isrc: meta.isrc?.toUpperCase() ?? null, releaseDate: meta.releaseDate ?? new Date(), lyrics: meta.lyrics ?? null,
        status: "DRAFT", uploadedById: user.id,
      },
    });
    await prisma.upload.create({ data: { userId: user.id, originalName: file.name.slice(0, 200), mime: kind.mime, size: buf.length, storageKey: key, trackId: track.id } });
    await audit(user.id, "track.upload", `track:${track.id}`, { title: track.title, license: meta.license });
    invalidateFeatures();
    return { track: { id: track.id, status: track.status, durationMs } };
  } catch (e) {
    await storage().delete(key).catch(() => undefined);
    throw e;
  }
});
