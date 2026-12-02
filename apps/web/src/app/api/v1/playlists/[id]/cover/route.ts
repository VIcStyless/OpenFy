// SPDX-License-Identifier: AGPL-3.0-only
// A playlist's own cover (PNG/JPEG/WebP ≤ 4 MB, verified by magic bytes), set by its owner;
// DELETE goes back to the generated artwork. Served via /api/v1/media.
import { randomBytes } from "node:crypto";
import { prisma } from "@openfy/database";
import { ApiError, badRequest, forbidden, notFound, route } from "@/server/http";
import { sniffImage } from "@/server/sniff";
import { storage } from "@/server/storage";

const OURS = "/api/v1/media/";

async function ownPlaylist(id: string, userId: string) {
  const p = await prisma.playlist.findUnique({ where: { id }, select: { id: true, ownerId: true, coverUrl: true } });
  if (!p) throw notFound("Playlist");
  if (p.ownerId !== userId) throw forbidden("Only the playlist's owner can change its cover");
  return p;
}

async function dropOld(coverUrl: string | null) {
  if (coverUrl?.startsWith(`${OURS}covers/playlists/`)) await storage().delete(coverUrl.slice(OURS.length)).catch(() => undefined);
}

export const POST = route<{ id: string }>({ auth: "required", scope: "library:write", limit: { name: "playlist-cover", max: 30, windowSec: 3600 } }, async ({ req, params, user }) => {
  const p = await ownPlaylist(params.id, user.id);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw badRequest("Attach an image in the 'file' field");
  if (file.size > 4 * 1024 * 1024) throw new ApiError(413, "Image too large (max 4 MB)", "too_large");
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniffImage(buf);
  if (!kind) throw new ApiError(415, "Use a PNG, JPEG or WebP image", "unsupported_media");
  const key = `covers/playlists/${randomBytes(16).toString("hex")}.${kind.ext}`;
  await storage().put(key, buf, kind.mime);
  const coverUrl = `${OURS}${key}`;
  await prisma.playlist.update({ where: { id: p.id }, data: { coverUrl } });
  await dropOld(p.coverUrl);
  return { coverUrl };
});

export const DELETE = route<{ id: string }>({ auth: "required", scope: "library:write" }, async ({ params, user }) => {
  const p = await ownPlaylist(params.id, user.id);
  await prisma.playlist.update({ where: { id: p.id }, data: { coverUrl: null } });
  await dropOld(p.coverUrl);
  return { coverUrl: null };
});
