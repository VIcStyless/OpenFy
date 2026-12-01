import { describe, expect, it, vi } from "vitest";
import { signRoomToken, verifyRoomToken } from "@openfy/shared/room-token";
import { Room } from "./rooms";

const track = (id: string, durationMs = 60_000) => ({ id, title: id, artistName: "A", coverUrl: "", durationMs });

describe("Room state machine", () => {
  it("auto-plays the first queued track and orders the queue by votes", () => {
    vi.useFakeTimers();
    const r = new Room("ABC123", "Test", "host", () => undefined);
    r.join({ userId: "host", username: "h", displayName: "H" });
    r.join({ userId: "u2", username: "u", displayName: "U" });
    r.add(track("t1"), "host");
    expect(r.state.current?.trackId).toBe("t1");
    const a = r.add(track("t2"), "host");
    const b = r.add(track("t3"), "u2");
    r.vote(b.id, "host");
    expect(r.state.queue.map((q) => q.trackId)).toEqual(["t3", "t2"]);
    r.vote(b.id, "host"); // toggle off
    r.vote(a.id, "u2");
    expect(r.state.queue[0]?.trackId).toBe("t2");
    vi.useRealTimers();
  });

  it("enforces host control unless everyone may control", () => {
    const r = new Room("ABC123", "Test", "host", () => undefined);
    r.add(track("t1"), "host");
    expect(() => r.pause("guest")).toThrow(/host/);
    r.setEveryoneControls("host", true);
    expect(() => r.pause("guest")).not.toThrow();
    expect(() => r.setEveryoneControls("guest", false)).toThrow();
  });

  it("tracks position across pause/seek and advances when a track ends", () => {
    vi.useFakeTimers();
    let t = 1_000_000;
    const changed = vi.fn();
    const r = new Room("ABC123", "Test", "host", changed, () => t);
    r.add(track("t1", 10_000), "host");
    r.add(track("t2", 10_000), "host");
    t += 3000;
    expect(r.positionMs()).toBe(3000);
    r.pause("host");
    t += 5000;
    expect(r.positionMs()).toBe(3000);
    r.seek("host", 8000);
    r.play("host");
    t += 1000;
    expect(r.positionMs()).toBe(9000);
    vi.advanceTimersByTime(10_000);
    expect(changed).toHaveBeenCalled();
    expect(r.state.current?.trackId).toBe("t2");
    r.dispose();
    vi.useRealTimers();
  });

  it("rejects duplicates, sanitizes chat and caps history", () => {
    const r = new Room("ABC123", "Test", "host", () => undefined);
    r.add(track("t1"), "host");
    r.add(track("t2"), "host");
    expect(() => r.add(track("t2"), "host")).toThrow(/already/);
    r.chat("host", "h", "  hi\u0000there  ");
    expect(r.state.chat[0]?.text).toBe("hi there");
    for (let i = 0; i < 80; i++) r.chat("host", "h", `m${i}`);
    expect(r.state.chat.length).toBe(50);
    r.dispose();
  });
});

describe("room tokens", () => {
  const secret = "x".repeat(32);
  const payload = { code: "ABC123", roomName: "R", hostId: "h", userId: "u", username: "u", displayName: "U", exp: Date.now() + 60_000 };
  it("round-trips and rejects tampering, wrong secrets and expiry", () => {
    const tok = signRoomToken(payload, secret);
    expect(verifyRoomToken(tok, secret)?.userId).toBe("u");
    expect(verifyRoomToken(tok, "y".repeat(32))).toBeNull();
    const [body, sig] = tok.split(".");
    const forged = Buffer.from(JSON.stringify({ ...payload, userId: "admin" })).toString("base64url");
    expect(verifyRoomToken(`${forged}.${sig}`, secret)).toBeNull();
    expect(verifyRoomToken(`${body}.`, secret)).toBeNull();
    expect(verifyRoomToken(signRoomToken({ ...payload, exp: Date.now() - 1 }, secret), secret)).toBeNull();
  });
});

describe("Room moderation and reactions", () => {
  const setup = () => {
    const r = new Room("MOD123", "Mod", "host", () => undefined);
    r.join({ userId: "host", username: "h", displayName: "H" });
    r.join({ userId: "u2", username: "u2", displayName: "U2" });
    r.join({ userId: "u3", username: "u3", displayName: "U3" });
    return r;
  };

  it("lets only the host remove people, and keeps them out", () => {
    const r = setup();
    expect(() => r.kick("u2", "u3")).toThrow(/Only the host/);
    expect(() => r.kick("host", "host")).toThrow(/yourself/);
    r.kick("host", "u2");
    expect(r.state.members.map((m) => m.userId)).toEqual(["host", "u3"]);
    expect(() => r.join({ userId: "u2", username: "u2", displayName: "U2" })).toThrow(/removed you/);
  });

  it("hands the room over to another member", () => {
    const r = setup();
    expect(() => r.transferHost("u2", "u3")).toThrow(/Only the host/);
    r.transferHost("host", "u3");
    expect(r.state.hostId).toBe("u3");
    expect(r.state.members.find((m) => m.isHost)?.userId).toBe("u3");
    expect(() => r.setEveryoneControls("host", true)).toThrow(/Only the host/);
    r.setEveryoneControls("u3", true);
  });

  it("lets authors and the host delete chat messages", () => {
    const r = setup();
    r.chat("u2", "u2", "hello");
    r.chat("u3", "u3", "spam");
    const [hello, spam] = r.state.chat;
    expect(() => r.deleteMessage("u3", hello!.id)).toThrow(/your own/);
    r.deleteMessage("u2", hello!.id);
    r.deleteMessage("host", spam!.id);
    expect(r.state.chat).toHaveLength(0);
  });

  it("accepts known reactions from members only", () => {
    const r = setup();
    expect(r.react("u2", "u2", "🔥")).toMatchObject({ userId: "u2", emoji: "🔥" });
    expect(() => r.react("u2", "u2", "<script>")).toThrow(/Unknown reaction/);
    expect(() => r.react("stranger", "s", "🔥")).toThrow(/Join the room/);
  });
});
