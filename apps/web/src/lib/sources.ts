"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// The listener's music sources: YouTube Music always (when the server has a key), Audius when
// they switch it on in Settings (or the server turns it on by default). World-catalog requests
// pass `audius=1|0` so the server answers with the right sources and caches stay separate.
import { sourcesLabel } from "@openfy/shared";
import { useApi } from "./api";
import { useMe } from "./session";

export interface ExternalConfig {
  youtube: boolean;
  youtubeSearch: boolean;
  youtubeSearchesLeft: number;
  /** "optional" = off unless switched on, "on" = on unless switched off, "off" = not offered, "only" = no YouTube key. */
  audius: "optional" | "on" | "off" | "only";
}

export function useSources() {
  const { me, loading } = useMe();
  const { data } = useApi<ExternalConfig>("external");
  const mode = data?.audius ?? "optional";
  const pref = me?.settings.audius ?? null;
  const audius = mode === "only" ? true : mode === "off" ? false : pref ?? mode === "on";
  return {
    /** Config and session are known: fetch world data only then, to avoid a second request. */
    ready: !!data && !loading,
    audius,
    youtube: data?.youtube ?? true,
    mode,
    canToggle: mode === "optional" || mode === "on",
    /** Query parameter for world-catalog requests. */
    param: `audius=${audius ? 1 : 0}`,
    label: sourcesLabel(audius),
  };
}
