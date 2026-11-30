// SPDX-License-Identifier: AGPL-3.0-only
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { __openfyPrisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.__openfyPrisma ??
  new PrismaClient({ log: process.env.PRISMA_LOG === "1" ? ["query", "warn", "error"] : ["warn", "error"] });

if (process.env.NODE_ENV !== "production") globalForPrisma.__openfyPrisma = prisma;

export * from "@prisma/client";
