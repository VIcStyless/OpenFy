import { describe, expect, it } from "vitest";
import {
  isSoundCloudUrn, mapSoundCloudPlaylist, mapSoundCloudTrack, mapSoundCloudUser, soundCloudArtwork, soundCloudCollection, soundCloudDate,
  soundCloudScene, soundCloudTags, soundCloudUrnFromWidgetTrack, soundCloudWidgetTrack, sortSoundCloud,
} from "../soundcloud";

// Shaped like the public API's Track / User / Playlist resources (https://developers.soundcloud.com/docs/api/explorer/open-api).
const user = { urn: "soundcloud:users:948745750", username: "Night Shift", avatar_url: "https://i1.sndcdn.com/avatars-000123-abc-large.jpg", permalink_url: "https://soundcloud.com/night-shift", followers_count: 1200, track_count: 34, city: "Berlin", country: "Germany" };
const track = {
  kind: "track", urn: "soundcloud:tracks:308946187", title: "Warehouse Tool", user, metadata_artist: "",
  artwork_url: "https://i1.sndcdn.com/artworks-000210-xyz-large.jpg", duration: 362000, genre: "Techno", tag_list: 'techno "hard techno" warehouse',
  playback_count: 51234, favoritings_count: 1888, reposts_count: 77, bpm: 140, created_at: "2024/05/02 21:10:00 +0000",
  permalink_url: "https://soundcloud.com/night-shift/warehouse-tool", access: "playable", streamable: true,
};

describe("SoundCloud identifiers", () => {
  it("validates URNs by kind", () => {
    expect(isSoundCloudUrn("soundcloud:tracks:1")).toBe(true);
    expect(isSoundCloudUrn("soundcloud:tracks:1", "users")).toBe(false);
    expect(isSoundCloudUrn("soundcloud:tracks:abc")).toBe(false);
    expect(isSoundCloudUrn("soundcloud:tracks:1/../me")).toBe(false);
  });
  it("turns track URNs into the widget's API URL and back", () => {
    expect(soundCloudWidgetTrack("soundcloud:tracks:308946187")).toBe("https://api.soundcloud.com/tracks/308946187");
    expect(soundCloudWidgetTrack("soundcloud:users:1")).toBeNull();
    expect(soundCloudUrnFromWidgetTrack("https://api.soundcloud.com/tracks/42")).toBe("soundcloud:tracks:42");
    expect(soundCloudUrnFromWidgetTrack("https://evil.example/tracks/42")).toBeNull();
  });
});

describe("mapping API resources", () => {
  it("maps a track with attribution fields", () => {
    const t = mapSoundCloudTrack(track)!;
    expect(t).toMatchObject({
      provider: "soundcloud", urn: "soundcloud:tracks:308946187", id: "https://api.soundcloud.com/tracks/308946187",
      title: "Warehouse Tool", artist: "Night Shift", durationMs: 362000, genre: "Techno", plays: 51234, likes: 1888, reposts: 77, bpm: 140,
      url: "https://soundcloud.com/night-shift/warehouse-tool", access: "playable",
    });
    expect(t.uploader).toEqual({ urn: user.urn, username: "Night Shift", avatarUrl: "https://i1.sndcdn.com/avatars-000123-abc-t300x300.jpg", url: "https://soundcloud.com/night-shift" });
    expect(t.artworkUrl).toBe("https://i1.sndcdn.com/artworks-000210-xyz-t500x500.jpg");
    expect(t.tags).toEqual(["techno", "hard techno", "warehouse"]);
  });

  it("credits the artist the uploader named, and falls back to the uploader's avatar", () => {
    const t = mapSoundCloudTrack({ ...track, metadata_artist: "DJ Guest", artwork_url: null })!;
    expect(t.artist).toBe("DJ Guest");
    expect(t.uploader.username).toBe("Night Shift");
    expect(t.artworkUrl).toBe("https://i1.sndcdn.com/avatars-000123-abc-t300x300.jpg");
  });

  it("keeps preview/blocked access honest", () => {
    expect(mapSoundCloudTrack({ ...track, access: "preview" })!.access).toBe("preview");
    expect(mapSoundCloudTrack({ ...track, access: "blocked" })!.access).toBe("blocked");
  });

  it("rejects resources without a valid URN or permalink", () => {
    expect(mapSoundCloudTrack({ ...track, urn: "soundcloud:users:1" })).toBeNull();
    expect(mapSoundCloudTrack({ ...track, permalink_url: "https://evil.example/x" })).toBeNull();
    expect(mapSoundCloudTrack(null)).toBeNull();
    expect(mapSoundCloudUser({ ...user, urn: "nope" })).toBeNull();
  });

  it("ignores artwork that isn't on SoundCloud's CDN", () => {
    expect(soundCloudArtwork("https://evil.example/a-large.jpg")).toBe("");
    expect(soundCloudArtwork("javascript:alert(1)")).toBe("");
    expect(soundCloudArtwork("https://i1.sndcdn.com/artworks-1-large.png", "t300x300")).toBe("https://i1.sndcdn.com/artworks-1-t300x300.png");
  });

  it("maps users and playlists", () => {
    expect(mapSoundCloudUser(user)).toMatchObject({ username: "Night Shift", followers: 1200, trackCount: 34, city: "Berlin" });
    const p = mapSoundCloudPlaylist({ urn: "soundcloud:playlists:9", title: "Peak Time", user, track_count: 12, duration: 3600000, likes_count: 40, permalink_url: "https://soundcloud.com/night-shift/sets/peak-time", playlist_type: "album" })!;
    expect(p).toMatchObject({ title: "Peak Time", trackCount: 12, kind: "album", owner: { username: "Night Shift" } });
    expect(p.artworkUrl).toContain("sndcdn.com");
  });
});

describe("collections, dates, tags and sorting", () => {
  it("reads linked-partitioning pages and only follows API next links", () => {
    expect(soundCloudCollection([1, 2])).toEqual({ items: [1, 2], next: null });
    expect(soundCloudCollection({ collection: [1], next_href: "https://api.soundcloud.com/tracks?cursor=abc" })).toEqual({ items: [1], next: "https://api.soundcloud.com/tracks?cursor=abc" });
    expect(soundCloudCollection({ collection: [1], next_href: "https://evil.example/" }).next).toBeNull();
  });
  it("formats created_at filters", () => {
    expect(soundCloudDate(new Date("2026-11-02T08:09:10.123Z"))).toBe("2026-11-02 08:09:10");
  });
  it("splits quoted tags", () => {
    expect(soundCloudTags('a "b c" a')).toEqual(["a", "b c"]);
    expect(soundCloudTags(null)).toEqual([]);
  });
  it("sorts the received page", () => {
    const a = mapSoundCloudTrack(track)!;
    const b = mapSoundCloudTrack({ ...track, urn: "soundcloud:tracks:2", playback_count: 10, duration: 60000, created_at: "2025/01/01 00:00:00 +0000" })!;
    expect(sortSoundCloud([b, a], "plays").map((t) => t.urn)).toEqual([a.urn, b.urn]);
    expect(sortSoundCloud([a, b], "newest").map((t) => t.urn)).toEqual([b.urn, a.urn]);
    expect(sortSoundCloud([a, b], "shortest").map((t) => t.urn)).toEqual([b.urn, a.urn]);
    expect(sortSoundCloud([a, b], "relevance")).toEqual([a, b]);
  });
  it("knows its discovery scenes", () => {
    expect(soundCloudScene("phonk")).toMatchObject({ q: "phonk" });
    expect(soundCloudScene("techno")).toMatchObject({ genres: "Techno" });
    expect(soundCloudScene("nope")).toBeNull();
  });
});
