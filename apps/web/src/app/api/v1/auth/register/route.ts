// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { hashPassword } from "@openfy/database/password";
import { registerSchema, hashString } from "@openfy/shared";
import { createSession } from "@/server/auth";
import { env } from "@/server/env";
import { ApiError, body, forbidden, route } from "@/server/http";

export const POST = route({ limit: { name: "register", max: 5, windowSec: 3600 } }, async ({ req, ip }) => {
  if (!env.allowRegistration) throw forbidden("Registration is closed on this server");
  const input = await body(req, registerSchema);
  const exists = await prisma.user.findFirst({
    where: { OR: [{ email: input.email }, { username: { equals: input.username, mode: "insensitive" } }] },
    select: { email: true },
  });
  if (exists) throw new ApiError(409, exists.email === input.email ? "An account with this email already exists" : "That username is taken", "conflict");
  const user = await prisma.user.create({
    data: {
      email: input.email, username: input.username.toLowerCase(), displayName: input.displayName,
      passwordHash: await hashPassword(input.password), avatarHue: hashString(input.username) % 360,
    },
  });
  await createSession(user.id, { userAgent: req.headers.get("user-agent") ?? "", ip });
  return { ok: true, username: user.username };
});
