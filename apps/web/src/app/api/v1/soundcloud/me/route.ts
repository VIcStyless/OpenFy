// SPDX-License-Identifier: AGPL-3.0-only
// The listener's connected SoundCloud account: profile, likes and playlists fetched live (GET), or
// disconnect — tokens revoked at SoundCloud and deleted here at once (DELETE).
import { route } from "@/server/http";
import { disconnect, myLibrary, soundcloudConfigured } from "@/server/services/soundcloud";

export const GET = route({ auth: "required", sessionOnly: true, limit: { name: "soundcloud-me", max: 120, windowSec: 3600 } }, async ({ user }) => {
  if (!soundcloudConfigured()) return { connected: false };
  const lib = await myLibrary(user.id);
  return lib ? { connected: true, ...lib } : { connected: false };
});

export const DELETE = route({ auth: "required", sessionOnly: true }, async ({ user }) => {
  await disconnect(user.id);
  return { connected: false };
});
