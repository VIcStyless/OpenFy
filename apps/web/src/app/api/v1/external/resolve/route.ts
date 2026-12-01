// SPDX-License-Identifier: AGPL-3.0-only
// Resolves a YouTube / SoundCloud link to display metadata (oEmbed). No audio is fetched.
import { z } from "zod";
import { body, route } from "@/server/http";
import { resolveExternal } from "@/server/services/external";

const Input = z.object({ url: z.string().trim().min(8, "Paste a link").max(500) });

export const POST = route({ scope: "read", limit: { name: "external-resolve", max: 60, windowSec: 3600 } }, async ({ req }) => {
  const { url } = await body(req, Input);
  return { item: await resolveExternal(url) };
});
