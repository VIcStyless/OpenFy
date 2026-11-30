// SPDX-License-Identifier: AGPL-3.0-only
// Audio streaming with HTTP Range support. Drafts are only streamable by staff or the uploader.
import { prisma } from "@openfy/database";
import { can } from "@openfy/shared";
import type { NextRequest } from "next/server";
import { authenticate } from "@/server/auth";
import { serveObject } from "@/server/storage";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await prisma.track.findUnique({ where: { id }, select: { audioKey: true, audioMime: true, status: true, uploadedById: true } });
  if (!t) return new Response("Not found", { status: 404 });
  if (t.status !== "PUBLISHED") {
    const { user } = await authenticate(req);
    if (!user || !(can(user.role, "catalog:write") || can(user.role, "uploads:review") || t.uploadedById === user.id)) return new Response("Not found", { status: 404 });
    return serveObject(t.audioKey, req.headers.get("range"), t.audioMime, "private, no-store");
  }
  return serveObject(t.audioKey, req.headers.get("range"), t.audioMime, "public, max-age=86400");
}
