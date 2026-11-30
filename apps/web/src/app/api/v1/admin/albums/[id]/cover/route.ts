// SPDX-License-Identifier: AGPL-3.0-only
// Cover upload (PNG/JPEG/WebP ≤ 5 MB, verified by magic bytes). Served via /api/v1/media.
import { randomBytes } from "node:crypto";
import { prisma } from "@openfy/database";
import { ApiError, badRequest, notFound, route } from "@/server/http";
import { audit } from "@/server/log";
import { sniffImage } from "@/server/sniff";
import { storage } from "@/server/storage";

export const POST = route<{ id: string }>({ permission: "catalog:write", limit: { name: "cover", max: 60, windowSec: 3600 } }, async ({ req, params, user }) => {
  const album = await prisma.album.findUnique({ where: { id: params.id } });
  if (!album) throw notFound("Album");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Attach an image in the 'file' field");
  if (file.size > 5 * 1024 * 1024) throw new ApiError(413, "Image too large (max 5 MB)", "too_large");
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniffImage(buf);
  if (!kind) throw new ApiError(415, "Use a PNG, JPEG or WebP image", "unsupported_media");
  const key = `covers/${randomBytes(16).toString("hex")}.${kind.ext}`;
  await storage().put(key, buf, kind.mime);
  await prisma.album.update({ where: { id: album.id }, data: { coverUrl: `/api/v1/media/${key}` } });
  await audit(user.id, "album.cover", `album:${album.id}`);
  return { coverUrl: `/api/v1/media/${key}` };
});
