// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { can, userAdminUpdateSchema } from "@openfy/shared";
import { ApiError, body, forbidden, notFound, route } from "@/server/http";
import { audit } from "@/server/log";

export const PATCH = route<{ id: string }>({ permission: "users:moderate" }, async ({ req, params, user }) => {
  const input = await body(req, userAdminUpdateSchema);
  const target = await prisma.user.findUnique({ where: { id: params.id } });
  if (!target) throw notFound("User");
  if (target.id === user.id) throw forbidden("You can't change your own role or status");
  if (input.role && !can(user.role, "users:roles")) throw forbidden("Only administrators can change roles");
  if (target.role === "ADMIN" && user.role !== "ADMIN") throw forbidden("Moderators can't act on administrators");
  if (target.role === "ADMIN" && (input.role && input.role !== "ADMIN" || input.status === "SUSPENDED")) {
    if ((await prisma.user.count({ where: { role: "ADMIN", status: "ACTIVE" } })) <= 1) throw new ApiError(409, "Can't remove the last active administrator", "conflict");
  }
  const updated = await prisma.user.update({ where: { id: target.id }, data: input });
  if (input.status === "SUSPENDED") await prisma.session.deleteMany({ where: { userId: target.id } });
  await audit(user.id, "user.update", `user:${target.id}`, input);
  return { user: { id: updated.id, role: updated.role, status: updated.status } };
});
