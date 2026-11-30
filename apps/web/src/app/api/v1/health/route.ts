// SPDX-License-Identifier: AGPL-3.0-only
import { prisma } from "@openfy/database";
import { NextResponse } from "next/server";
import { storage } from "@/server/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  const started = performance.now();
  let db = "ok";
  try { await prisma.$queryRaw`SELECT 1`; } catch { db = "down"; }
  return NextResponse.json(
    { status: db === "ok" ? "ok" : "degraded", db, storage: storage().name, dbLatencyMs: Math.round(performance.now() - started), version: "0.1.0" },
    { status: db === "ok" ? 200 : 503 },
  );
}
