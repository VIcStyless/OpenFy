// SPDX-License-Identifier: AGPL-3.0-only
// Playlist import: exact references (OpenFy JSON, YouTube/Audius links, OpenFy stream URLs) are
// verified; "Artist - Title" lines are matched against the OpenFy catalog, then Audius (when the
// listener has it on), then — within the server's YouTube search budget — YouTube Music.
// Unmatched lines are reported back.
import "server-only";
import { prisma } from "@openfy/database";
import { lyricsQueryTitle, parsePlaylistImport, primaryArtist, type ImportLine, type WorldTrackDTO } from "@openfy/shared";
import { badRequest } from "../http";
import { withRevision } from "./playlist-history";
import { prefetchYoutube, resolveAudius, search as audiusSearch, upsertWorld, youtubeSearch, youtubeSearchAvailable } from "./world";

const MAX_SEARCHES = 100;
const MAX_YOUTUBE_SEARCHES = 15;

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const sameSong = (candidateTitle: string, candidateArtist: string, line: { title: string; artist: string | null }) => {
  const t = norm(lyricsQueryTitle(candidateTitle)), want = norm(lyricsQueryTitle(line.title));
  if (!want || !(t === want || t.startsWith(want) || t.includes(want))) return false;
  return !line.artist || norm(candidateArtist).includes(norm(primaryArtist(line.artist))) || norm(candidateTitle).includes(norm(primaryArtist(line.artist)));
};

type Resolved = { trackId: string } | { worldTrackId: string } | null;

async function pool<T, R>(items: T[], size: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]!, i); }
  }));
  return out;
}

export async function importPlaylist(userId: string, content: string, title: string | undefined, allowYoutubeSearch: () => boolean, opts: { audius?: boolean } = {}) {
  let parsed;
  try {
    parsed = parsePlaylistImport(content, 500);
  } catch (e) {
    throw badRequest(e instanceof SyntaxError ? "That file isn't valid JSON." : (e as Error).message);
  }
  if (!parsed.lines.length) throw badRequest("No songs found in that file. Use one song per line, an M3U/CSV file or an OpenFy export.");

  await prefetchYoutube(parsed.lines.flatMap((l) => (l.kind === "world" && l.provider === "youtube" ? [l.id] : [])));
  let searches = 0, ytSearches = 0;
  const resolve = async (line: ImportLine): Promise<Resolved> => {
    try {
      switch (line.kind) {
        case "catalog": {
          const t = await prisma.track.findFirst({ where: { id: line.trackId, status: "PUBLISHED" }, select: { id: true } });
          return t ? { trackId: t.id } : null;
        }
        case "world": return { worldTrackId: (await upsertWorld([{ provider: line.provider, id: line.id }]))[0]! };
        case "audius-url": {
          const t = await resolveAudius(line.url);
          return { worldTrackId: (await upsertWorld([{ provider: "audius", id: t.id }]))[0]! };
        }
        case "unsupported": return null;
        case "search": {
          if (searches++ >= MAX_SEARCHES) return null;
          const own = await prisma.track.findFirst({
            where: { status: "PUBLISHED", title: { equals: lyricsQueryTitle(line.title), mode: "insensitive" }, ...(line.artist ? { artist: { name: { contains: primaryArtist(line.artist), mode: "insensitive" } } } : {}) },
            select: { id: true },
          });
          if (own) return { trackId: own.id };
          const q = [line.artist, line.title].filter(Boolean).join(" ").slice(0, 120);
          // Audius is unlimited, so it goes before YouTube's scarce searches when the listener has it on.
          const audius = opts.audius === false ? null : (await audiusSearch(q).catch(() => ({ tracks: [] as WorldTrackDTO[] }))).tracks.find((t) => sameSong(t.title, t.artist, line));
          if (audius) return { worldTrackId: (await upsertWorld([{ provider: "audius", id: audius.id }]))[0]! };
          if (ytSearches < MAX_YOUTUBE_SEARCHES && youtubeSearchAvailable()) {
            ytSearches++;
            const yt = (await youtubeSearch(q, allowYoutubeSearch).catch(() => [] as WorldTrackDTO[])).find((t) => sameSong(t.title, t.artist, line) || sameSong(`${t.artist} ${t.title}`, t.artist, line));
            if (yt) return { worldTrackId: (await upsertWorld([{ provider: "youtube", id: yt.id }]))[0]! };
          }
          return null;
        }
      }
    } catch {
      return null; // unplayable, removed or provider error: reported as not found
    }
  };
  const resolved = await pool(parsed.lines, 6, resolve);

  const name = (title?.trim() || parsed.title || "Imported playlist").slice(0, 100);
  const playlist = await prisma.playlist.create({ data: { title: name, description: "Imported", ownerId: userId, isPublic: false } });
  let pos = 0;
  const data = resolved.flatMap((r) => (r ? [{ playlistId: playlist.id, trackId: "trackId" in r ? r.trackId : null, worldTrackId: "worldTrackId" in r ? r.worldTrackId : null, position: (pos += 1024), addedById: userId }] : []));
  await withRevision(playlist.id, userId, `Imported ${data.length} song${data.length === 1 ? "" : "s"}`, async () => {
    if (data.length) await prisma.playlistTrack.createMany({ data });
  });
  const unmatched = parsed.lines.filter((_, i) => !resolved[i]).map((l) => l.label).slice(0, 200);
  return { playlist: { id: playlist.id, title: playlist.title }, added: data.length, total: parsed.lines.length, unmatched, searchLimitReached: searches > MAX_SEARCHES };
}
