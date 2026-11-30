// SPDX-License-Identifier: AGPL-3.0-only
import { route } from "@/server/http";
import { listPlugins } from "@/server/services/plugins";

export const GET = route({ auth: "optional" }, async () => ({ items: (await listPlugins()).map((p) => p.manifest) }));
