"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Actions for the song that's playing, wherever the player shows it: favourite (a like for OpenFy
// songs, a save to the library for YouTube, Audius and SoundCloud songs) and add to a playlist —
// each only where the song's provider allows it (see PROVIDERS: SoundCloud songs can't join OpenFy
// playlists; local files stay on the device).
import { PROVIDERS, type ExternalItemDTO } from "@openfy/shared";
import { Heart, ListPlus } from "lucide-react";
import { LikeButton } from "@/components/music";
import { IconButton, cn } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import type { PlayerTrack } from "@/lib/player";
import { useMe, useRequireAuth } from "@/lib/session";
import { useDialogs } from "@/lib/stores";
import { toast } from "@/lib/toast";

function SaveRemote({ track, size }: { track: PlayerTrack; size: "sm" | "md" }) {
  const { me } = useMe();
  const guard = useRequireAuth();
  const saved = useApi<{ items: ExternalItemDTO[] }>(me ? "me/external" : null);
  const item = saved.data?.items.find((i) => i.provider === track.source && i.externalId === track.externalId);
  const toggle = guard(async () => {
    try {
      if (item?.id) {
        await api(`me/external/${item.id}`, { method: "DELETE" });
        toast.success(`Removed "${track.title}" from your library`);
      } else {
        if (!track.externalUrl) return;
        await api("me/external", { body: { url: track.externalUrl } });
        toast.success(`Saved "${track.title}" to your library`);
      }
      await saved.mutate();
    } catch (e) {
      toast.error(e);
    }
  }, "Sign in to save songs");
  const on = !!item;
  return (
    <IconButton label={on ? "Remove from your library" : "Save to your library"} size={size} active={on} onClick={toggle}
      className={cn(on && (track.source === "soundcloud" ? "!text-[#ff7a33]" : "!text-accent"))}>
      <Heart className={cn("size-4", on && "fill-current")} />
    </IconButton>
  );
}

export function CurrentTrackActions({ track, size = "sm", className }: { track: PlayerTrack; size?: "sm" | "md"; className?: string }) {
  const open = useDialogs((s) => s.open);
  const guard = useRequireAuth();
  const rules = PROVIDERS[track.source];
  const canAdd = rules.capabilities.playlistEntries && (track.source === "catalog" || !!track.externalId);
  const addIds = track.source === "catalog" ? [track.id] : [`world:${track.source}:${track.externalId}`];
  return (
    <div className={cn("flex shrink-0 items-center", className)}>
      {track.source === "catalog" ? <LikeButton track={{ id: track.id }} size={size} />
        : rules.capabilities.save && track.externalUrl ? <SaveRemote track={track} size={size} /> : null}
      {canAdd && (
        <IconButton label="Add to playlist" size={size} onClick={guard(() => open({ addToPlaylist: addIds }), "Sign in to build playlists")}>
          <ListPlus className="size-4" />
        </IconButton>
      )}
    </div>
  );
}
