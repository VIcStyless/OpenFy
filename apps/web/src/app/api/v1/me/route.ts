// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { verifyPassword } from "@openfy/database/password";
import { profileSchema } from "@openfy/shared";
import { z } from "zod";
import { destroySession } from "@/server/auth";
import { meDto } from "@/server/services/me";
import { ApiError, body, route } from "@/server/http";
import { audit } from "@/server/log";

export const GET = route({ auth: "optional" }, async ({ user }) => ({ user: user ? await meDto(user.id) : null }));

export const PATCH = route({ auth: "required", sessionOnly: true }, async ({ req, user }) => {
  const input = await body(req, profileSchema);
  await prisma.user.update({ where: { id: user.id }, data: input });
  return { user: await meDto(user.id) };
});

/** Permanently deletes the account and all associated data (cascades). Requires the password. */
export const DELETE = route({ auth: "required", sessionOnly: true, limit: { name: "delete-account", max: 5, windowSec: 3600 } }, async ({ req, user }) => {
  const { password } = await body(req, z.object({ password: z.string().min(1).max(200) }));
  const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  if (!(await verifyPassword(password, u.passwordHash))) throw new ApiError(401, "Incorrect password", "invalid_credentials");
  if (u.role === "ADMIN" && (await prisma.user.count({ where: { role: "ADMIN" } })) <= 1) throw new ApiError(409, "You are the last administrator. Promote someone else first.", "conflict");
  await destroySession();
  await prisma.user.delete({ where: { id: user.id } });
  await audit(null, "account.delete", `user:${user.id}`);
  return { ok: true };
});
