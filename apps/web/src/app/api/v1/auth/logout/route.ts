// SPDX-License-Identifier: AGPL-3.0-only
import { destroySession } from "@/server/auth";
import { route } from "@/server/http";

export const POST = route({ sessionOnly: true }, async () => {
  await destroySession();
  return { ok: true };
});
