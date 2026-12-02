// SPDX-License-Identifier: AGPL-3.0-only
// A SoundCloud creator and their public tracks.
import { route } from "@/server/http";
import { creator, notConfigured, soundcloudConfigured } from "@/server/services/soundcloud";

export const GET = route<{ urn: string }>({ auth: "required", limit: { name: "soundcloud-browse", max: 240, windowSec: 3600 } }, async ({ params, req }) => {
  if (!soundcloudConfigured()) throw notConfigured();
  return creator(decodeURIComponent(params.urn), req.nextUrl.searchParams.get("cursor") ?? undefined);
});
