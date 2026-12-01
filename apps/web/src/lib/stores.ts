"use client";
// Small cross-component stores: likes (optimistic), and global dialogs.
import { create } from "zustand";
import { api } from "./api";
import { toast } from "./toast";

interface LikeState {
  overrides: Record<string, boolean>;
  toggle: (trackId: string, current: boolean) => Promise<void>;
}

export const useLikes = create<LikeState>((set, get) => ({
  overrides: {},
  toggle: async (trackId, current) => {
    const next = !current;
    set({ overrides: { ...get().overrides, [trackId]: next } });
    try {
      await api(`tracks/${trackId}/like`, { method: next ? "PUT" : "DELETE" });
      toast.success(next ? "Added to Liked Songs" : "Removed from Liked Songs");
    } catch (e) {
      set({ overrides: { ...get().overrides, [trackId]: current } });
      toast.error(e);
    }
  },
}));

export function useIsLiked(trackId: string | undefined, fallback?: boolean) {
  return useLikes((s) => (trackId && trackId in s.overrides ? s.overrides[trackId]! : !!fallback));
}

interface DialogState {
  /** Catalog track ids, or "world:<provider>:<id>" for world-catalog items. */
  addToPlaylist: string[] | null;
  report: { targetType: "track" | "playlist" | "user" | "artist" | "album"; targetId: string; label: string } | null;
  shortcuts: boolean;
  open: (patch: Partial<Omit<DialogState, "open" | "close">>) => void;
  close: (key: "addToPlaylist" | "report" | "shortcuts") => void;
}

export const useDialogs = create<DialogState>((set) => ({
  addToPlaylist: null,
  report: null,
  shortcuts: false,
  open: (patch) => set(patch),
  close: (key) => set({ [key]: key === "shortcuts" ? false : null } as Partial<DialogState>),
}));
