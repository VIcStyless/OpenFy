// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { reportSchema } from "@openfy/shared";
import { body, route } from "@/server/http";

export const POST = route({ auth: "required", sessionOnly: true, limit: { name: "report", max: 20, windowSec: 3600 } }, async ({ req, user }) => {
  const input = await body(req, reportSchema);
  const r = await prisma.report.create({ data: { ...input, reporterId: user.id } });
  return { report: { id: r.id, status: r.status } };
});
