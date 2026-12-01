// SPDX-License-Identifier: AGPL-3.0-only
// Plans are fully modelled; no payment provider is wired yet. With PAYMENTS_PROVIDER=demo a plan
// change is recorded immediately and clearly labelled as a demo (no money involved).
import { prisma } from "@openfy/database";
import { PLANS } from "@openfy/shared";
import { z } from "zod";
import { env } from "@/server/env";
import { ApiError, body, route } from "@/server/http";
import { audit } from "@/server/log";

export const GET = route({ auth: "optional" }, async ({ user }) => {
  const current = user ? await prisma.subscription.findFirst({ where: { userId: user.id, status: "active" }, orderBy: { createdAt: "desc" } }) : null;
  return { plans: PLANS, provider: env.paymentsProvider, currentPlan: user?.plan ?? null, subscription: current };
});

export const POST = route({ auth: "required", sessionOnly: true, limit: { name: "sub", max: 10, windowSec: 3600 } }, async ({ req, user }) => {
  const { plan } = await body(req, z.object({ plan: z.enum(["FREE", "PLUS", "FAMILY", "ARTIST_PRO"]) }));
  // Without a payment provider only switching back to Free is possible.
  if (env.paymentsProvider !== "demo" && plan !== "FREE") throw new ApiError(501, "Paid plans aren't available yet — every feature is free.", "not_implemented");
  await prisma.subscription.updateMany({ where: { userId: user.id, status: "active" }, data: { status: "canceled", canceledAt: new Date() } });
  if (plan !== "FREE") {
    await prisma.subscription.create({ data: { userId: user.id, plan, status: "active", provider: "demo", currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000) } });
  }
  await prisma.user.update({ where: { id: user.id }, data: { plan } });
  await audit(user.id, "subscription.change", `user:${user.id}`, { plan, provider: env.paymentsProvider });
  return { plan, provider: env.paymentsProvider };
});
