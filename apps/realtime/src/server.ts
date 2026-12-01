// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy Rooms — realtime synchronized listening (Socket.IO).
//
// Trust model: clients present a short-lived HMAC token issued by the web API
// (POST /api/v1/rooms/:code/token). Track metadata is fetched from the public catalog API,
// never taken from the client.

import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyRoomToken, type RoomTokenPayload } from "@openfy/shared/room-token";
import { Server, type Socket } from "socket.io";
import { Room, type TrackInfo } from "./rooms";

const rootEnv = join(dirname(fileURLToPath(import.meta.url)), "../../../.env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const PORT = Number(process.env.REALTIME_PORT ?? 4001);
const APP_URL = process.env.APP_URL ?? "http://localhost:3000";
const API_URL = process.env.REALTIME_API_URL ?? APP_URL; // internal URL to reach the web app
const SECRET = process.env.REALTIME_SECRET ?? "";
if (!SECRET || SECRET === "change-me") {
  console.error("[realtime] REALTIME_SECRET is not set. Run `pnpm bootstrap` or set it in .env.");
  process.exit(1);
}

const rooms = new Map<string, Room>();
const trackCache = new Map<string, { at: number; info: TrackInfo }>();

/** OpenFy track ids, or "audius:<id>" / "youtube:<id>" for world-catalog songs (verified by the web API). */
async function fetchTrack(id: string): Promise<TrackInfo> {
  const world = /^(audius|youtube):([A-Za-z0-9_-]{1,32})$/.exec(id);
  if (!world && !/^[a-z0-9]{10,40}$/i.test(id)) throw new Error("Invalid track");
  const cached = trackCache.get(id);
  if (cached && Date.now() - cached.at < 300_000) return cached.info;
  let info: TrackInfo;
  if (world) {
    const res = await fetch(`${API_URL}/api/v1/world/track/${world[1]}/${world[2]}`);
    if (!res.ok) throw new Error("That song can't be played in rooms");
    const { track } = (await res.json()) as { track: { title: string; artist: string; artworkUrl: string; durationMs: number } };
    // The room clock needs to know when a song ends.
    if (!track.durationMs) throw new Error("That song's length is unknown, so it can't be played in rooms");
    info = { id, title: track.title, artistName: track.artist, coverUrl: track.artworkUrl, durationMs: track.durationMs };
  } else {
    const res = await fetch(`${API_URL}/api/v1/tracks/${id}`);
    if (!res.ok) throw new Error("Track not found");
    const { track } = (await res.json()) as { track: { id: string; title: string; artist: { name: string }; coverUrl: string; durationMs: number } };
    info = { id: track.id, title: track.title, artistName: track.artist.name, coverUrl: track.coverUrl, durationMs: track.durationMs };
  }
  trackCache.set(id, { at: Date.now(), info });
  return info;
}

const http = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", rooms: rooms.size, connections: io.engine.clientsCount }));
    return;
  }
  res.writeHead(404).end();
});

const io = new Server(http, {
  cors: { origin: [APP_URL], credentials: false },
  maxHttpBufferSize: 16 * 1024,
  pingInterval: 20_000,
});

const broadcast = (room: Room) => io.to(room.state.code).emit("room:state", { ...room.state, serverTime: Date.now() });

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  const payload = typeof token === "string" ? verifyRoomToken(token, SECRET) : null;
  if (!payload) return next(new Error("unauthorized"));
  socket.data.user = payload;
  next();
});

io.on("connection", (socket: Socket) => {
  const u = socket.data.user as RoomTokenPayload;
  let room = rooms.get(u.code);
  if (!room) {
    room = new Room(u.code, u.roomName, u.hostId, broadcast);
    rooms.set(u.code, room);
  }
  try {
    room.join({ userId: u.userId, username: u.username, displayName: u.displayName });
  } catch (e) {
    socket.emit("room:error", { message: (e as Error).message });
    socket.disconnect(true);
    return;
  }
  socket.join(u.code);
  broadcast(room);

  // Per-socket rate limit: 30 events / 10 s.
  let bucket = 0;
  const resetTimer = setInterval(() => (bucket = 0), 10_000);

  const handle = (event: string, fn: (payload: Record<string, unknown>) => Promise<void> | void) =>
    socket.on(event, async (payload: unknown, ack?: (r: unknown) => void) => {
      if (++bucket > 30) {
        socket.emit("room:error", { message: "Slow down a little." });
        return;
      }
      try {
        await fn((payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>);
        broadcast(room!);
        ack?.({ ok: true });
      } catch (e) {
        const message = (e as Error).message || "Something went wrong";
        socket.emit("room:error", { message });
        ack?.({ ok: false, error: message });
      }
    });

  handle("queue:add", async (p) => { room!.add(await fetchTrack(String(p.trackId ?? "")), u.userId); });
  handle("queue:vote", (p) => room!.vote(String(p.itemId ?? ""), u.userId));
  handle("queue:remove", (p) => room!.remove(String(p.itemId ?? ""), u.userId));
  handle("playback:play", () => room!.play(u.userId));
  handle("playback:pause", () => room!.pause(u.userId));
  handle("playback:seek", (p) => room!.seek(u.userId, Number(p.positionMs) || 0));
  handle("playback:skip", () => room!.skip(u.userId));
  handle("room:settings", (p) => room!.setEveryoneControls(u.userId, Boolean(p.everyoneControls)));
  handle("chat:send", (p) => room!.chat(u.userId, u.username, String(p.text ?? "")));
  handle("chat:delete", (p) => room!.deleteMessage(u.userId, String(p.messageId ?? "")));
  handle("member:kick", (p) => {
    const target = String(p.userId ?? "");
    room!.kick(u.userId, target);
    // Disconnect every connection of the removed member from this room.
    for (const id of io.sockets.adapter.rooms.get(u.code) ?? []) {
      const s = io.sockets.sockets.get(id);
      if ((s?.data.user as RoomTokenPayload | undefined)?.userId === target) {
        s!.emit("room:error", { message: "The host removed you from this room", fatal: true });
        s!.disconnect(true);
      }
    }
  });
  handle("room:host", (p) => room!.transferHost(u.userId, String(p.userId ?? "")));
  // Reactions are ephemeral: broadcast, not stored (and not counted as a state change).
  socket.on("reaction:send", (p: unknown) => {
    if (++bucket > 30) return;
    try {
      const emoji = String((p as { emoji?: unknown } | null)?.emoji ?? "");
      io.to(u.code).emit("room:reaction", room!.react(u.userId, u.username, emoji));
    } catch (e) {
      socket.emit("room:error", { message: (e as Error).message });
    }
  });
  socket.on("time:ping", (_: unknown, ack?: (t: number) => void) => ack?.(Date.now()));

  socket.on("disconnect", () => {
    clearInterval(resetTimer);
    // Only remove the member if they have no other open connection to this room.
    const still = [...(io.sockets.adapter.rooms.get(u.code) ?? [])].some((id) => (io.sockets.sockets.get(id)?.data.user as RoomTokenPayload | undefined)?.userId === u.userId);
    if (!still) room!.leave(u.userId);
    broadcast(room!);
  });
});

// Dispose rooms that have been empty for 15 minutes.
setInterval(() => {
  for (const [code, r] of rooms) {
    if (r.emptySince && Date.now() - r.emptySince > 15 * 60_000) {
      r.dispose();
      rooms.delete(code);
    }
  }
}, 60_000);

http.listen(PORT, () => console.log(`[realtime] OpenFy Rooms listening on :${PORT} (origin ${APP_URL})`));
