import { describe, expect, it } from "vitest";
import { cleanSoundCloudTitle, parseExternalUrl, soundCloudTrackFromEmbed } from "../external";

describe("parseExternalUrl", () => {
  it("parses YouTube, YouTube Music and short links", () => {
    expect(parseExternalUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")).toMatchObject({ provider: "youtube", videoId: "dQw4w9WgXcQ" });
    expect(parseExternalUrl("https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=abc")).toMatchObject({ provider: "youtube", url: "https://music.youtube.com/watch?v=dQw4w9WgXcQ" });
    expect(parseExternalUrl("https://youtu.be/dQw4w9WgXcQ?si=x")).toMatchObject({ videoId: "dQw4w9WgXcQ" });
    expect(parseExternalUrl("https://youtube.com/shorts/dQw4w9WgXcQ")).toMatchObject({ videoId: "dQw4w9WgXcQ" });
  });
  it("parses SoundCloud tracks and short links", () => {
    expect(parseExternalUrl("https://soundcloud.com/artist-name/track_1?si=123")).toEqual({ provider: "soundcloud", url: "https://soundcloud.com/artist-name/track_1", short: false });
    expect(parseExternalUrl("https://on.soundcloud.com/AbC123")).toMatchObject({ short: true });
  });
  it("parses Audius tracks and rejects playlists and app pages", () => {
    expect(parseExternalUrl("https://audius.co/FerBronckers/fer-bronckers-drunken-banana")).toEqual({ provider: "audius", url: "https://audius.co/FerBronckers/fer-bronckers-drunken-banana" });
    expect(parseExternalUrl("https://audius.co/Audius/playlist/hot-new")).toBeNull();
    expect(parseExternalUrl("https://audius.co/trending/week")).toBeNull();
    expect(parseExternalUrl("https://audius.co/deadmau5")).toBeNull();
  });
  it("rejects everything else", () => {
    for (const bad of [
      "https://www.youtube.com/playlist?list=PL123", "https://www.youtube.com/@channel", "https://evil.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ", "https://soundcloud.com/artist/sets/album", "https://soundcloud.com/artist",
      "javascript:alert(1)", "not a url", "https://youtu.be/short",
    ]) expect(parseExternalUrl(bad), bad).toBeNull();
  });
});

describe("SoundCloud helpers", () => {
  it("extracts the API track URL and rejects playlists", () => {
    const html = '<iframe width="100%" src="https://w.soundcloud.com/player/?visual=true&url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F293&show_artwork=true"></iframe>';
    expect(soundCloudTrackFromEmbed(html)).toBe("https://api.soundcloud.com/tracks/293");
    expect(soundCloudTrackFromEmbed(html.replace("tracks", "playlists"))).toBeNull();
  });
  it("cleans titles", () => {
    expect(cleanSoundCloudTitle("Song by Someone", "Someone")).toBe("Song");
    expect(cleanSoundCloudTitle("Song", "Someone")).toBe("Song");
  });
});
