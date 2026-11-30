// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { hashPassword, verifyPassword } from "@openfy/database/password";
import { changePasswordSchema } from "@openfy/shared";
import { createSession } from "@/server/auth";
import { ApiError, body, route } from "@/server/http";

export const POST = route({ auth: "required", sessionOnly: true, limit: { name: "pw", max: 10, windowSec: 3600 } }, async ({ req, user, ip }) => {
  const input = await body(req, changePasswordSchema);
  const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  if (!(await verifyPassword(input.currentPassword, u.passwordHash))) throw new ApiError(401, "Current password is incorrect", "invalid_credentials");
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(input.newPassword) } });
  // Sign out every other device, keep this one.
  await prisma.session.deleteMany({ where: { userId: user.id } });
  await createSession(user.id, { userAgent: req.headers.get("user-agent") ?? "", ip });
  return { ok: true };
});
