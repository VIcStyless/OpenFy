"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Which radio station a song starts (shared by Now Playing, the Related tab and the command palette).
import { soundCloudUrnFromWidgetTrack } from "@openfy/shared";
import type { PlayerTrack, RadioSeed } from "./player";

/** The radio station a song starts, or null when its source has none here. */
export function radioSeedFor(t: PlayerTrack, soundCloudSearch: boolean): RadioSeed | null {
  const label = `${t.title} Radio`;
  if (t.source === "catalog") return { type: "track", id: t.id, label };
  if (t.source === "youtube" && t.externalId) return { type: "world-ytsong", id: t.externalId, label };
  if (t.source === "audius" && t.externalId) return { type: "world-track", id: t.externalId, label };
  if (t.source === "soundcloud" && soundCloudSearch && t.externalId) {
    const urn = soundCloudUrnFromWidgetTrack(t.externalId);
    return urn ? { type: "soundcloud", id: urn, label } : null;
  }
  return null;
}

