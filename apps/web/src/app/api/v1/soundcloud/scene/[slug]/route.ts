// SPDX-License-Identifier: AGPL-3.0-only
// Popular new uploads in an underground scene (last 30 days, by plays) from SoundCloud's API.
import { route } from "@/server/http";
import { notConfigured, sceneTracks, soundcloudConfigured } from "@/server/services/soundcloud";

export const GET = route<{ slug: string }>({ auth: "required", limit: { name: "soundcloud-scene", max: 120, windowSec: 3600 } }, async ({ params }) => {
  if (!soundcloudConfigured()) throw notConfigured();
  return sceneTracks(params.slug);
});
