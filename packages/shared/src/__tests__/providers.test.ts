import { describe, expect, it } from "vitest";
import { canJoinQueue, canShareQueue, PROVIDERS, sessionFor, SOURCE_IDS, type SourceId } from "../providers";

describe("provider registry", () => {
  it("describes every source the player knows", () => {
    expect(SOURCE_IDS.sort()).toEqual(["audius", "catalog", "local", "soundcloud", "youtube"]);
    for (const id of SOURCE_IDS) expect(PROVIDERS[id].id).toBe(id);
  });

  it("only lets OpenFy's engine process audio it actually plays", () => {
    for (const p of Object.values(PROVIDERS)) if (p.playback === "embed") expect(p.rules.audioProcessing).toBe(false);
  });

  it("keeps SoundCloud in sessions of its own", () => {
    expect(canShareQueue("soundcloud", "soundcloud")).toBe(true);
    for (const other of ["catalog", "local", "youtube", "audius"] as SourceId[]) {
      expect(canShareQueue("soundcloud", other)).toBe(false);
      expect(canShareQueue(other, "soundcloud")).toBe(false);
    }
    expect(canShareQueue("youtube", "local")).toBe(true);
    expect(PROVIDERS.soundcloud.capabilities.playlistEntries).toBe(false);
    expect(PROVIDERS.soundcloud.rules.serverCache).toBe("session");
  });

  it("never lets local files reach the server", () => {
    expect(PROVIDERS.local.rules.serverCache).toBe("never");
    expect(PROVIDERS.local.capabilities.playlistEntries).toBe(false);
  });
});

describe("sessionFor", () => {
  const list: { id: string; source: SourceId }[] = [
    { id: "a", source: "youtube" },
    { id: "b", source: "soundcloud" },
    { id: "c", source: "local" },
    { id: "d", source: "soundcloud" },
    { id: "e", source: "audius" },
  ];

  it("starting a SoundCloud song keeps only SoundCloud songs, in order", () => {
    const s = sessionFor(list, 3);
    expect(s.items.map((t) => t.id)).toEqual(["b", "d"]);
    expect(s.index).toBe(1);
    expect(s.left).toBe(3);
  });

  it("starting another source leaves the SoundCloud songs out", () => {
    const s = sessionFor(list, 2);
    expect(s.items.map((t) => t.id)).toEqual(["a", "c", "e"]);
    expect(s.index).toBe(1);
    expect(s.left).toBe(2);
  });

  it("handles empty lists and out-of-range starts", () => {
    expect(sessionFor([], 0)).toEqual({ items: [], index: 0, left: 0 });
    expect(sessionFor(list, 99).items.map((t) => t.id)).toEqual(["a", "c", "e"]);
  });

  it("canJoinQueue refuses to mix SoundCloud into another session and vice versa", () => {
    expect(canJoinQueue(["youtube", "local"], ["audius"])).toBe(true);
    expect(canJoinQueue(["youtube"], ["soundcloud"])).toBe(false);
    expect(canJoinQueue(["soundcloud"], ["soundcloud"])).toBe(true);
    expect(canJoinQueue(["soundcloud"], ["catalog"])).toBe(false);
    expect(canJoinQueue([], ["soundcloud", "youtube"])).toBe(false);
  });
});
