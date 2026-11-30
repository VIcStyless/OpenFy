"use client";
// Shared "play this collection" helpers.
import type { AlbumDTO, PlaylistDTO } from "@openfy/shared";
import { api } from "./api";
import { usePlayer } from "./player";
import { toast } from "./toast";

export async function playPlaylist(id: string, title: string, shuffle = false) {
  try {
    const { playlist } = await api<{ playlist: PlaylistDTO }>(`playlists/${id}`);
    if (!playlist.tracks?.length) return toast.info("This playlist is empty.");
    if (shuffle && !usePlayer.getState().shuffle) usePlayer.getState().toggleShuffle();
    usePlayer.getState().playDTOs(playlist.tracks, shuffle ? Math.floor(Math.random() * playlist.tracks.length) : 0, { type: "playlist", id, label: title, href: `/playlist/${id}` });
  } catch (e) {
    toast.error(e);
  }
}

export async function playAlbum(id: string, title: string, slug: string) {
  try {
    const { album } = await api<{ album: AlbumDTO }>(`albums/${id}`);
    usePlayer.getState().playDTOs(album.tracks ?? [], 0, { type: "album", id, label: title, href: `/album/${slug}` });
  } catch (e) {
    toast.error(e);
  }
}
