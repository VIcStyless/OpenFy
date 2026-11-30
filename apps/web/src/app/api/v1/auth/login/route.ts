// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { DUMMY_HASH, verifyPassword } from "@openfy/database/password";
import { loginSchema } from "@openfy/shared";
import { createSession } from "@/server/auth";
import { ApiError, body, route } from "@/server/http";
import { rateLimit } from "@/server/ratelimit";

export const POST = route({ limit: { name: "login-ip", max: 20, windowSec: 900 } }, async ({ req, ip }) => {
  const input = await body(req, loginSchema);
  const id = input.identifier.toLowerCase();
  // Per-account throttle on top of the per-IP one (credential-stuffing protection).
  if (!rateLimit(`login-acct:${id}`, 8, 900).ok) throw new ApiError(429, "Too many attempts for this account. Try again in a few minutes.", "rate_limited");
  const user = await prisma.user.findFirst({ where: id.includes("@") ? { email: id } : { username: id } });
  const ok = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new ApiError(401, "Incorrect email/username or password", "invalid_credentials");
  if (user.status === "SUSPENDED") throw new ApiError(403, "This account is suspended. Contact the server administrator.", "suspended");
  await createSession(user.id, { userAgent: req.headers.get("user-agent") ?? "", ip });
  return { ok: true, username: user.username };
});
