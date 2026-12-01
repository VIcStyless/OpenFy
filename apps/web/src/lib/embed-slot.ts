"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Lets a page offer a place ("slot") where the official YouTube player should appear — e.g. the
// Now Playing page shows the video where the cover art would be. The iframe itself never moves
// in the DOM (moving it would reload it); the dock just positions itself over the slot.
import { create } from "zustand";

export const useEmbedSlot = create<{ slot: HTMLElement | null; setSlot: (el: HTMLElement | null) => void }>((set) => ({
  slot: null,
  setSlot: (slot) => set({ slot }),
}));
