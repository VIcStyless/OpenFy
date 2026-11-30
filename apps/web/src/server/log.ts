// SPDX-License-Identifier: AGPL-3.0-only
import "server-only";
import { prisma } from "@openfy/database";

/** Persists server errors for the admin "Error logs" view (without request bodies or secrets). */
export async function logError(e: unknown, route = "", level: "error" | "warn" = "error") {
  const err = e instanceof Error ? e : new Error(String(e));
  console.error(`[openfy] ${route}`, err);
  try {
    await prisma.errorLog.create({
      data: { level, route: route.slice(0, 200), message: err.message.slice(0, 1000), context: { name: err.name, stack: (err.stack ?? "").split("\n").slice(0, 8).join("\n") } },
    });
  } catch {
    /* the database itself may be the problem — console output above is the fallback */
  }
}

export async function audit(actorId: string | null, action: string, target = "", meta: Record<string, unknown> = {}) {
  await prisma.auditLog.create({ data: { actorId, action, target, meta: meta as object } });
}
