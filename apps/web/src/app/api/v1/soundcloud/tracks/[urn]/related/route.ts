// SPDX-License-Identifier: AGPL-3.0-only
// Tracks SoundCloud relates to a track (used for SoundCloud-only radio and "Related" on Now Playing).
import { route } from "@/server/http";
import { notConfigured, related, soundcloudConfigured } from "@/server/services/soundcloud";

export const GET = route<{ urn: string }>({ auth: "required", limit: { name: "soundcloud-browse", max: 240, windowSec: 3600 } }, async ({ params }) => {
  if (!soundcloudConfigured()) throw notConfigured();
  return { tracks: await related(decodeURIComponent(params.urn)) };
});
