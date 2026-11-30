// SPDX-License-Identifier: AGPL-3.0-only
// Public media (cover images only). Audio is served exclusively through /tracks/:id/stream.
import type { NextRequest } from "next/server";
import { serveObject } from "@/server/storage";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

export async function GET(req: NextRequest, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join("/");
  const ext = key.split(".").pop() ?? "";
  if (!key.startsWith("covers/") || !TYPES[ext]) return new Response("Not found", { status: 404 });
  return serveObject(key, req.headers.get("range"), TYPES[ext]!, "public, max-age=31536000, immutable");
}
