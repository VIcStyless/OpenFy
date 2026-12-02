"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// "More options" menu for a world-catalog track (shared by world lists and mixed playlists).

import { useMods } from "@/lib/mods";
import { PROVIDER_LABEL, worldArtistHref, type WorldTrackDTO } from "@openfy/shared";
import { ExternalLink, ListEnd, ListPlus, ListStart, PencilLine, Radio, User } from "lucide-react";
import { useRouter } from "next/navigation";
import type { MenuItem } from "@/components/music";
import { fromWorld, usePlayer } from "@/lib/player";
import { useRequireAuth } from "@/lib/session";
import { useDialogs } from "@/lib/stores";
import { toast } from "@/lib/toast";

export function useWorldTrackMenu(t: WorldTrackDTO, extra: MenuItem[] = []): MenuItem[] {
  const router = useRouter();
  const addToQueue = usePlayer((s) => s.addToQueue);
  const startRadio = usePlayer((s) => s.startRadio);
  const open = useDialogs((s) => s.open);
  const guard = useRequireAuth();
  return [
    { label: "Play next", icon: <ListStart />, onClick: () => { if (addToQueue([fromWorld(t)], "next")) toast.info(`"${t.title}" will play next`); } },
    { label: "Add to queue", icon: <ListEnd />, onClick: () => { if (addToQueue([fromWorld(t)])) toast.info("Added to queue"); } },
    { label: "Add to playlist", icon: <ListPlus />, onClick: guard(() => open({ addToPlaylist: [`world:${t.provider}:${t.id}`] }), "Sign in to build playlists") },
    { label: "Start track radio", icon: <Radio />, onClick: () => void startRadio({ type: t.provider === "youtube" ? "world-ytsong" : "world-track", id: t.id, label: `${t.title} Radio` }) },
    { label: "Go to artist", icon: <User />, onClick: () => router.push(worldArtistHref(t)!), hidden: !t.artistId },
    { label: "Customize display…", icon: <PencilLine />, onClick: () => useMods.getState().edit({ key: `${t.provider}:${t.id}`, title: t.title, artist: t.artist, coverUrl: t.artworkUrl, source: t.provider }) },
    ...extra,
    { label: `Open on ${PROVIDER_LABEL[t.provider]}`, icon: <ExternalLink />, onClick: () => window.open(t.url, "_blank", "noopener,noreferrer") },
  ];
}
