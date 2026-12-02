import { describe, expect, it } from "vitest";
import { activeLineIndex, isSyncedLrc, lrcToPlain, lyricsFromText, lyricsQueryTitle, parseLrc, primaryArtist, transcriptToLines } from "../lyrics";

describe("parseLrc", () => {
  it("parses timestamps with 2- and 3-digit fractions and skips metadata", () => {
    const lines = parseLrc("[ar:Someone]\n[ti:Song]\n[00:01.50]First\n[00:03.123] Second  line \n[01:02]Third");
    expect(lines).toEqual([
      { timeMs: 1500, text: "First" },
      { timeMs: 3123, text: "Second line" },
      { timeMs: 62000, text: "Third" },
    ]);
  });

  it("expands repeated timestamps, keeps instrumental breaks and sorts", () => {
    const lines = parseLrc("[00:10.00][00:30.00]Chorus\n[00:20.00]\n[00:05.00]Intro");
    expect(lines.map((l) => [l.timeMs, l.text])).toEqual([[5000, "Intro"], [10000, "Chorus"], [20000, ""], [30000, "Chorus"]]);
  });

  it("applies [offset] (positive = earlier) and removes enhanced word timings", () => {
    const lines = parseLrc("[offset:+500]\n[00:02.00]<00:02.00>Hello <00:02.50>world");
    expect(lines).toEqual([{ timeMs: 1500, text: "Hello world" }]);
    expect(parseLrc("[offset:-250]\n[00:01.00]x")[0]!.timeMs).toBe(1250);
  });

  it("handles CRLF and ignores untimed text", () => {
    expect(parseLrc("just text\r\n[00:00.10]a\r\n")).toEqual([{ timeMs: 100, text: "a" }]);
  });
});

describe("activeLineIndex", () => {
  const lines = parseLrc("[00:01.00]a\n[00:02.00]b\n[00:04.00]c");
  it("finds the current line by position", () => {
    expect(activeLineIndex(lines, 0)).toBe(-1);
    expect(activeLineIndex(lines, 1000)).toBe(0);
    expect(activeLineIndex(lines, 3999)).toBe(1);
    expect(activeLineIndex(lines, 9e9)).toBe(2);
    expect(activeLineIndex([], 5)).toBe(-1);
  });
});

describe("lyricsFromText", () => {
  it("detects timestamped text and builds plain text from it", () => {
    expect(isSyncedLrc("[00:01.00]a")).toBe(true);
    expect(isSyncedLrc("Verse\n[Chorus]")).toBe(false);
    const dto = lyricsFromText("[00:01.00]a\n[00:02.00]b", "openfy", 120)!;
    expect(dto.synced).toHaveLength(2);
    expect(dto.plain).toBe("a\nb");
    expect(dto.durationSec).toBe(120);
    expect(lyricsFromText("Plain words\nmore", "file")).toMatchObject({ synced: null, plain: "Plain words\nmore" });
    expect(lyricsFromText("   ", "file")).toBeNull();
    expect(lrcToPlain("[00:01.00]x\n[00:02.00]\n[00:03.00]\n[00:04.00]\n[00:05.00]y")).toBe("x\n\ny");
  });
});

describe("lookup clean-up", () => {
  it("strips features and remaster suffixes from titles", () => {
    expect(lyricsQueryTitle("Song (feat. Someone)")).toBe("Song");
    expect(lyricsQueryTitle("Song [ft. A & B]")).toBe("Song");
    expect(lyricsQueryTitle("Song - 2011 Remaster")).toBe("Song");
    expect(lyricsQueryTitle("Song (Remastered 2009)")).toBe("Song");
    expect(lyricsQueryTitle("Song feat. Someone")).toBe("Song");
    expect(lyricsQueryTitle("Live Forever (Live)")).toBe("Live Forever (Live)");
  });

  it("keeps the first credited artist", () => {
    expect(primaryArtist("Anuel AA ft Cosculluela, Chris Jedi")).toBe("Anuel AA");
    expect(primaryArtist("Ian Lucas x Fede Vigevani")).toBe("Ian Lucas");
    expect(primaryArtist("Simon & Garfunkel")).toBe("Simon");
    expect(primaryArtist("Lil Nas X")).toBe("Lil Nas X");
    expect(primaryArtist("Florence and the Machine")).toBe("Florence and the Machine");
  });
});

describe("transcriptToLines", () => {
  it("keeps timed lines and drops noise and invented credits", () => {
    const lines = transcriptToLines([
      { timestamp: [0, 4.2], text: " [Música]" },
      { timestamp: [4.2, 8], text: " Hoy te vi pasar" },
      { timestamp: [8, 9], text: " ♪ ♪" },
      { timestamp: [9, 12.5], text: " y no supe qué decir" },
      { timestamp: [200, null], text: " Subtítulos realizados por la comunidad de Amara.org" },
    ]);
    expect(lines).toEqual([{ timeMs: 4200, text: "Hoy te vi pasar" }, { timeMs: 9000, text: "y no supe qué decir" }]);
  });

  it("collapses a line repeated more than twice in a row", () => {
    const lines = transcriptToLines([0, 2, 4, 6, 8].map((t) => ({ timestamp: [t, t + 2] as [number, number], text: "oh oh oh" })));
    expect(lines.map((l) => l.timeMs)).toEqual([0, 2000]);
  });

  it("splits long chunks at sentence ends across the chunk's time", () => {
    const lines = transcriptToLines([{ timestamp: [10, 20], text: "Esta noche no quiero dormir. Quiero bailar contigo hasta que salga el sol!" }]);
    expect(lines).toEqual([{ timeMs: 10000, text: "Esta noche no quiero dormir." }, { timeMs: 15000, text: "Quiero bailar contigo hasta que salga el sol!" }]);
  });

  it("ignores chunks without a valid start", () => {
    expect(transcriptToLines([{ timestamp: [Number.NaN, 2], text: "hola" }, { timestamp: [-1, 2], text: "adiós" }])).toEqual([]);
  });
});
