"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Custom mods: how songs in your library look on this device — your own title, artist name or
// cover image. Presentation only: the audio, the provider's data and anything shared with others
// stay untouched, and an "edited" mark always shows the original and where the song comes from.
import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface Mod { title?: string; artist?: string; /** Small JPEG data URL made on this device. */ cover?: string }
export interface ModTarget { key: string; title: string; artist: string; coverUrl: string; source: string }

/** One key per song and source: "catalog:<id>", "youtube:<id>", "audius:<id>", "soundcloud:<url>", "local:<id>". */
export const modKey = (t: { source: string; id: string; externalId?: string }) =>
  t.source === "catalog" || t.source === "local" ? `${t.source}:${t.id}` : `${t.source}:${t.externalId ?? t.id.slice(t.id.indexOf(":") + 1)}`;

const MAX_ENTRIES = 150;

interface ModState {
  mods: Record<string, Mod>;
  editing: ModTarget | null;
  set: (key: string, mod: Mod) => void;
  reset: (key: string) => void;
  edit: (target: ModTarget | null) => void;
}

export const useMods = create<ModState>()(
  persist(
    (set, get) => ({
      mods: {},
      editing: null,
      set: (key, mod) => {
        const clean: Mod = {};
        if (mod.title?.trim()) clean.title = mod.title.trim().slice(0, 200);
        if (mod.artist?.trim()) clean.artist = mod.artist.trim().slice(0, 200);
        if (mod.cover?.startsWith("data:image/")) clean.cover = mod.cover;
        const mods = { ...get().mods };
        delete mods[key];
        if (Object.keys(clean).length) mods[key] = clean;
        const keys = Object.keys(mods);
        if (keys.length > MAX_ENTRIES) for (const k of keys.slice(0, keys.length - MAX_ENTRIES)) delete mods[k];
        set({ mods });
      },
      reset: (key) => { const mods = { ...get().mods }; delete mods[key]; set({ mods }); },
      edit: (editing) => set({ editing }),
    }),
    { name: "openfy:mods", partialize: (s) => ({ mods: s.mods }) },
  ),
);

/** What to show for a song: your edits on top of the original. */
export function useDisplay<T extends { title: string; artist: string; coverUrl?: string }>(key: string | null, original: T) {
  const mod = useMods((s) => (key ? s.mods[key] : undefined));
  return {
    title: mod?.title ?? original.title,
    artist: mod?.artist ?? original.artist,
    coverUrl: mod?.cover ?? original.coverUrl ?? "",
    edited: !!mod,
  };
}

/** Shrinks an image to a square JPEG (≤ 320 px) so a custom cover stays small on the device. */
export async function shrinkImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  if (file.size > 15 * 1024 * 1024) throw new Error("That image is too large (max 15 MB).");
  const bmp = await createImageBitmap(file);
  const size = Math.min(320, Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const scale = Math.max(size / bmp.width, size / bmp.height);
  const w = bmp.width * scale;
  const h = bmp.height * scale;
  ctx.drawImage(bmp, (size - w) / 2, (size - h) / 2, w, h);
  bmp.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}
