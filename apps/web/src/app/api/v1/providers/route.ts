// SPDX-License-Identifier: AGPL-3.0-only
// Every music source this server offers, what it can do here and what it needs: the registry's
// capabilities and rules plus this server's configuration (and, signed in, the listener's choices).
import { PROVIDERS, type SourceId } from "@openfy/shared";
import { env } from "@/server/env";
import { route } from "@/server/http";
import { isConnected, soundcloudConfigured } from "@/server/services/soundcloud";

export const GET = route({ auth: "optional" }, async ({ user }) => {
  const audiusOffered = env.audiusMode !== "off" || !env.youtubeApiKey;
  const sc = soundcloudConfigured();
  const status: Record<SourceId, { available: boolean; configured: boolean; note: string | null }> = {
    catalog: { available: true, configured: true, note: null },
    local: { available: true, configured: true, note: "Files stay on your device." },
    youtube: { available: !!env.youtubeApiKey, configured: !!env.youtubeApiKey, note: env.youtubeApiKey ? null : "This server has no YouTube Data API key; YouTube links still play." },
    audius: { available: audiusOffered, configured: true, note: audiusOffered ? null : "Turned off on this server." },
    soundcloud: { available: true, configured: sc, note: sc ? null : "Search needs SoundCloud API credentials on the server; SoundCloud links still play in SoundCloud's player." },
  };
  return {
    providers: Object.values(PROVIDERS).map((p) => ({ ...p, ...status[p.id] })),
    soundcloud: { search: sc, connect: sc && !!user, connected: sc && user ? await isConnected(user.id) : false },
  };
});
