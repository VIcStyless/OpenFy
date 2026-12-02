// SPDX-License-Identifier: AGPL-3.0-only
// Errors that happen in listeners' browsers (crashed pages, uncaught exceptions), so the admin
// "Error logs" view shows real problems. Only the message, a short stack and the page path are
// kept — no query strings, no user data, no request bodies — and reports are rate limited.
import { prisma } from "@openfy/database";
import { z } from "zod";
import { body, route } from "@/server/http";

const Report = z.object({
  message: z.string().trim().min(1).max(500),
  stack: z.string().max(4000).optional(),
  path: z.string().max(300),
  kind: z.enum(["boundary", "error", "rejection"]),
  digest: z.string().max(100).optional(),
});

export const POST = route({ auth: "optional", limit: { name: "client-errors", max: 20, windowSec: 3600 } }, async ({ req }) => {
  const r = await body(req, Report, 16 * 1024);
  const path = r.path.split("?")[0]!.split("#")[0]!.slice(0, 200);
  await prisma.errorLog.create({
    data: {
      level: "error",
      route: `client:${path}`,
      message: r.message.slice(0, 500),
      context: { kind: r.kind, digest: r.digest ?? null, stack: (r.stack ?? "").split("\n").slice(0, 8).join("\n").slice(0, 2000) },
    },
  });
  return undefined;
});
