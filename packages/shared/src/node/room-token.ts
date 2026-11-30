// SPDX-License-Identifier: AGPL-3.0-only
// Short-lived HMAC tokens that let the realtime server trust room membership without a DB call.
// Node-only (uses node:crypto) — import via "@openfy/shared/room-token".
import { createHmac, timingSafeEqual } from "node:crypto";

export interface RoomTokenPayload {
  code: string;
  roomName: string;
  hostId: string;
  userId: string;
  username: string;
  displayName: string;
  exp: number; // unix ms
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");

export function signRoomToken(p: RoomTokenPayload, secret: string): string {
  if (!secret || secret.length < 16) throw new Error("REALTIME_SECRET is missing or too short");
  const body = b64(JSON.stringify(p));
  return `${body}.${b64(createHmac("sha256", secret).update(body).digest())}`;
}

export function verifyRoomToken(token: string, secret: string): RoomTokenPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig || !secret) return null;
  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as RoomTokenPayload;
    return p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}
