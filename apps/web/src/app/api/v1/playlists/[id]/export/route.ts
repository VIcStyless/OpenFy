// SPDX-License-Identifier: AGPL-3.0-only
// Download a playlist as M3U, XSPF, CSV or OpenFy JSON (anyone who can see it).
import { EXPORT_FORMATS, exportPlaylist, type ExportFormat, type ExportItem } from "@openfy/shared";
import { env } from "@/server/env";
import { badRequest, route } from "@/server/http";
import { playlistDetail } from "@/server/services/playlists";

export const GET = route<{ id: string }>({ auth: "optional", scope: "read", limit: { name: "playlist-export", max: 120, windowSec: 3600 } }, async ({ req, params, user }) => {
  const format = (req.nextUrl.searchParams.get("format") ?? "m3u") as ExportFormat;
  const meta = EXPORT_FORMATS.find((f) => f.id === format);
  if (!meta) throw badRequest("Format must be m3u, xspf, csv or json");
  const p = await playlistDetail(params.id, user?.id ?? null);
  const base = env.appUrl.replace(/\/$/, "");
  const items: ExportItem[] = (p.items ?? []).map((i) => i.kind === "catalog"
    ? { title: i.track.title, artist: i.track.artist.name, album: i.track.album?.title ?? null, durationMs: i.track.durationMs, url: `${base}/api/v1/tracks/${i.track.id}/stream`, ref: { kind: "catalog", trackId: i.track.id } }
    : { title: i.track.title, artist: i.track.artist, album: null, durationMs: i.track.durationMs, url: i.track.url, ref: { kind: "world", provider: i.track.provider, id: i.track.id } });
  const body = exportPlaylist({ title: p.title, description: p.description, items }, format);
  const name = p.title.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().slice(0, 60) || "playlist";
  return new Response(body, {
    headers: {
      "Content-Type": `${meta.mime}; charset=utf-8`,
      "Content-Disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_")}.${meta.ext}"; filename*=UTF-8''${encodeURIComponent(`${name}.${meta.ext}`)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
