import { describe, expect, it } from "vitest";
import { exportPlaylist, parsePlaylistImport, type ExportPlaylist } from "../playlist-io";

const pl: ExportPlaylist = {
  title: "Road <trip> & more",
  description: "Summer",
  items: [
    { title: "Song, with comma", artist: "Ana \"A\"", album: "LP", durationMs: 201_400, url: "https://openfy.test/api/v1/tracks/ckabcdefgh123/stream", ref: { kind: "catalog", trackId: "ckabcdefgh123" } },
    { title: "=SUM(1)", artist: "Bot", album: null, durationMs: 0, url: "https://music.youtube.com/watch?v=dQw4w9WgXcQ", ref: { kind: "world", provider: "youtube", id: "dQw4w9WgXcQ" } },
  ],
};

describe("exportPlaylist", () => {
  it("writes M3U with durations and URLs", () => {
    const m3u = exportPlaylist(pl, "m3u");
    expect(m3u.split("\n").slice(0, 4)).toEqual(["#EXTM3U", "#PLAYLIST:Road <trip> & more", '#EXTINF:201,Ana "A" - Song, with comma', "https://openfy.test/api/v1/tracks/ckabcdefgh123/stream"]);
    expect(m3u).toContain("#EXTINF:-1,Bot - =SUM(1)");
  });

  it("escapes XSPF and neutralises spreadsheet formulas in CSV", () => {
    const x = exportPlaylist(pl, "xspf");
    expect(x).toContain("<title>Road &lt;trip&gt; &amp; more</title>");
    expect(x).toContain("<creator>Ana &quot;A&quot;</creator>");
    const csv = exportPlaylist(pl, "csv").split("\r\n");
    expect(csv[0]).toBe("Title,Artist,Album,Duration (s),Source,URL");
    expect(csv[1]).toBe('"Song, with comma","Ana ""A""",LP,201,openfy,https://openfy.test/api/v1/tracks/ckabcdefgh123/stream');
    expect(csv[2]!.startsWith(`"'=SUM(1)"`)).toBe(true);
  });

  it("round-trips through OpenFy JSON with exact references", () => {
    const parsed = parsePlaylistImport(exportPlaylist(pl, "json"));
    expect(parsed.title).toBe("Road <trip> & more");
    expect(parsed.lines).toEqual([
      { kind: "catalog", trackId: "ckabcdefgh123", label: 'Ana "A" - Song, with comma' },
      { kind: "world", provider: "youtube", id: "dQw4w9WgXcQ", label: "Bot - =SUM(1)" },
    ]);
  });
});

describe("parsePlaylistImport", () => {
  it("reads M3U titles and links", () => {
    const r = parsePlaylistImport(exportPlaylist(pl, "m3u"));
    expect(r.title).toBe("Road <trip> & more");
    expect(r.lines.map((l) => l.kind)).toEqual(["catalog", "world"]);
    const local = parsePlaylistImport("#EXTM3U\n#EXTINF:200,Daft Punk - One More Time\n/music/daft punk/one more time.mp3\n/music/unknown.flac");
    expect(local.lines).toEqual([
      { kind: "search", artist: "Daft Punk", title: "One More Time", label: "Daft Punk - One More Time" },
      { kind: "search", artist: null, title: "unknown", label: "unknown" },
    ]);
  });

  it("reads CSV exports from other tools by header names", () => {
    const r = parsePlaylistImport("Track Name;Artist Name(s);Album\nBlinding Lights;The Weeknd;After Hours\n\"Song; quoted\";Someone;X");
    expect(r.lines).toEqual([
      { kind: "search", artist: "The Weeknd", title: "Blinding Lights", label: "The Weeknd - Blinding Lights" },
      { kind: "search", artist: "Someone", title: "Song; quoted", label: "Someone - Song; quoted" },
    ]);
    // Our own CSV export comes back with exact links.
    expect(parsePlaylistImport(exportPlaylist(pl, "csv")).lines.map((l) => l.kind)).toEqual(["catalog", "world"]);
  });

  it("reads plain text lines and reports links it can't use", () => {
    const r = parsePlaylistImport("1. Queen - Bohemian Rhapsody\nhttps://youtu.be/dQw4w9WgXcQ\nhttps://audius.co/someone/a-track\nhttps://open.spotify.com/track/abc\nJust a title");
    expect(r.lines.map((l) => l.kind)).toEqual(["search", "world", "audius-url", "unsupported", "search"]);
    expect(r.lines[0]).toMatchObject({ artist: "Queen", title: "Bohemian Rhapsody" });
  });

  it("rejects JSON that isn't an OpenFy export and caps the number of lines", () => {
    expect(() => parsePlaylistImport('{"foo":1}')).toThrow(/OpenFy playlist/);
    expect(parsePlaylistImport(Array.from({ length: 30 }, (_, i) => `Artist - Song ${i}`).join("\n"), 10).lines).toHaveLength(10);
  });
});
