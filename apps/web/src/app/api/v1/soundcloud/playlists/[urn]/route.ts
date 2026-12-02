// SPDX-License-Identifier: AGPL-3.0-only
// A SoundCloud playlist or album and its tracks.
import { route } from "@/server/http";
import { notConfigured, playlist, soundcloudConfigured } from "@/server/services/soundcloud";

export const GET = route<{ urn: string }>({ auth: "required", limit: { name: "soundcloud-browse", max: 240, windowSec: 3600 } }, async ({ params }) => {
  if (!soundcloudConfigured()) throw notConfigured();
  return playlist(decodeURIComponent(params.urn));
});
