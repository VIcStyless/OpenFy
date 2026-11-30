// SPDX-License-Identifier: AGPL-3.0-only
import { notFound, route } from "@/server/http";
import { listPlugins } from "@/server/services/plugins";

export const GET = route<{ id: string }>({ auth: "optional" }, async ({ params }) => {
  const p = (await listPlugins()).find((x) => x.manifest.id === params.id);
  if (!p) throw notFound("Plugin");
  return p;
});
