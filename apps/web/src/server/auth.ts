// SPDX-License-Identifier: AGPL-3.0-only
// Sessions (opaque random tokens; only their SHA-256 is stored) and personal API tokens.
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { prisma } from "@openfy/database";
import type { RoleName } from "@openfy/shared";
import { env } from "./env";

export const SESSION_COOKIE = "openfy_session";
const SESSION_DAYS = 30;

export type TokenScope = "read" | "library:write" | "playlists:write" | "playback:write";

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: RoleName;
  status: "ACTIVE" | "SUSPENDED";
  plan: string;
  scopes?: string[];
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

const userSelect = { id: true, username: true, displayName: true, role: true, status: true, plan: true } as const;

export async function createSession(userId: string, meta: { userAgent?: string; ip?: string }) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await prisma.session.create({
    data: { userId, tokenHash: sha256(token), expiresAt, userAgent: (meta.userAgent ?? "").slice(0, 200), ip: (meta.ip ?? "").slice(0, 64) },
  });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, { httpOnly: true, secure: env.isProd, sameSite: "lax", path: "/", expires: expiresAt });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.delete(SESSION_COOKIE);
}

async function userFromSessionToken(token: string): Promise<AuthUser | null> {
  const session = await prisma.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { select: userSelect } } });
  if (!session) return null;
  if (session.expiresAt < new Date()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  if (Date.now() - session.lastUsedAt.getTime() > 3_600_000) {
    await prisma.session.update({ where: { id: session.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
    await prisma.user.update({ where: { id: session.userId }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
  }
  return session.user as AuthUser;
}

async function userFromApiToken(raw: string): Promise<AuthUser | null> {
  const token = await prisma.apiToken.findUnique({ where: { tokenHash: sha256(raw) }, include: { user: { select: userSelect } } });
  if (!token || (token.expiresAt && token.expiresAt < new Date())) return null;
  if (!token.lastUsedAt || Date.now() - token.lastUsedAt.getTime() > 600_000) {
    await prisma.apiToken.update({ where: { id: token.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
  }
  return { ...(token.user as AuthUser), scopes: token.scopes };
}

export async function authenticate(req: NextRequest): Promise<{ user: AuthUser | null; via: "session" | "token" | null }> {
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    const user = await userFromApiToken(auth.slice(7).trim());
    return { user, via: user ? "token" : null };
  }
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return { user: null, via: null };
  const user = await userFromSessionToken(token);
  return { user, via: user ? "session" : null };
}

/** For server components / layouts. */
export async function currentUser(): Promise<AuthUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? userFromSessionToken(token) : null;
}

export function newApiToken(): { raw: string; hash: string; prefix: string } {
  const raw = `ofy_${randomBytes(24).toString("base64url")}`;
  return { raw, hash: sha256(raw), prefix: raw.slice(0, 10) };
}
