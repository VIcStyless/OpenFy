"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Places where the official YouTube/SoundCloud player should appear. The iframe itself never moves
// in the DOM (moving it would reload it); the dock just positions itself over the active place:
//   slot   — offered by a page, e.g. Now Playing shows the video where the cover art would be;
//   desk   — the square the sidebar reserves on large screens (240 × 240);
//   mobile — the 200 × 200 place the layout reserves above the player bar on small screens.
// The layout reserves real space, so the player never covers the page.
import { create } from "zustand";

type Setter = (el: HTMLElement | null) => void;

export const useEmbedSlot = create<{
  slot: HTMLElement | null; desk: HTMLElement | null; mobile: HTMLElement | null;
  setSlot: Setter; setDesk: Setter; setMobile: Setter;
}>((set) => ({
  slot: null,
  desk: null,
  mobile: null,
  setSlot: (slot) => set({ slot }),
  setDesk: (desk) => set({ desk }),
  setMobile: (mobile) => set({ mobile }),
}));
