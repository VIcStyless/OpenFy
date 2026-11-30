// SPDX-License-Identifier: AGPL-3.0-only
// Deterministic generative cover art (original artwork, no licensing concerns).
import { generateCoverSvg, type ArtKind } from "@openfy/shared";
import type { NextRequest } from "next/server";

const KINDS = new Set<ArtKind>(["album", "artist", "playlist", "genre", "mood", "user"]);

export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string; seed: string }> }) {
  const { kind, seed } = await params;
  if (!KINDS.has(kind as ArtKind)) return new Response("Not found", { status: 404 });
  const hueRaw = Number(req.nextUrl.searchParams.get("hue"));
  const label = req.nextUrl.searchParams.get("label")?.slice(0, 40) || undefined;
  const svg = generateCoverSvg({ seed: seed.slice(0, 80), kind: kind as ArtKind, hue: Number.isFinite(hueRaw) && req.nextUrl.searchParams.has("hue") ? hueRaw % 360 : undefined, label });
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
