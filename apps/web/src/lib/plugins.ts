"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Browser side of the plugin system: which plugins are enabled (per device) and the host instance.
import { PluginHost, type PluginManifest, type PluginPermission } from "@openfy/plugins";
import type { TrackDTO } from "@openfy/shared";
import { create } from "zustand";
import { api } from "./api";
import { currentTrack, usePlayer } from "./player";
import { useToasts } from "./toast";

const KEY = "openfy:plugins";

export interface PluginCommand { pluginId: string; id: string; label: string }

interface PluginState {
  enabled: Record<string, PluginPermission[]>;
  commands: PluginCommand[];
  paletteOpen: boolean;
  enable: (m: PluginManifest, granted: PluginPermission[]) => Promise<void>;
  disable: (id: string) => void;
  run: (c: PluginCommand) => void;
  setPalette: (open: boolean) => void;
}

let host: PluginHost | null = null;

function readEnabled(): Record<string, PluginPermission[]> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; }
}

export const usePlugins = create<PluginState>((set, get) => ({
  enabled: {},
  commands: [],
  paletteOpen: false,
  enable: async (m, granted) => {
    const enabled = { ...get().enabled, [m.id]: granted };
    localStorage.setItem(KEY, JSON.stringify(enabled));
    set({ enabled });
    await loadPlugin(m.id, granted);
  },
  disable: (id) => {
    const enabled = { ...get().enabled };
    delete enabled[id];
    localStorage.setItem(KEY, JSON.stringify(enabled));
    host?.unload(id);
    set({ enabled, commands: get().commands.filter((c) => c.pluginId !== id) });
  },
  run: (c) => host?.runCommand(c.pluginId, c.id),
  setPalette: (paletteOpen) => set({ paletteOpen }),
}));

function getHost(): PluginHost {
  if (host) return host;
  host = new PluginHost({
    getPlayerState: () => {
      const s = usePlayer.getState();
      const t = currentTrack(s);
      return {
        track: t ? { id: t.id, title: t.title, artist: t.artist, album: t.album ?? null, durationMs: t.durationMs, bpm: t.bpm ?? null } : null,
        playing: s.status === "playing", positionMs: Math.round(s.position * 1000), volume: s.volume,
      };
    },
    play: () => usePlayer.getState().play(),
    pause: () => usePlayer.getState().pause(),
    next: () => usePlayer.getState().next(),
    previous: () => usePlayer.getState().previous(),
    setVolume: (v) => usePlayer.getState().setVolume(v),
    notify: (name, text) => useToasts.getState().push({ text, title: name, tone: "info" }),
    registerCommand: (pluginId, cmd) => {
      if (!cmd.id || !cmd.label) return;
      usePlugins.setState((s) => ({ commands: [...s.commands.filter((c) => !(c.pluginId === pluginId && c.id === cmd.id)), { pluginId, ...cmd }] }));
    },
    // Only public catalog fields are exposed — never user data.
    searchCatalog: async (q) => {
      const r = await api<{ tracks: TrackDTO[] }>(`search?type=tracks&q=${encodeURIComponent(q)}`);
      return r.tracks.slice(0, 20).map((t) => ({ id: t.id, title: t.title, artist: t.artist.name, durationMs: t.durationMs, bpm: t.bpm }));
    },
  });
  return host;
}

async function loadPlugin(id: string, granted: PluginPermission[]) {
  const { manifest, code } = await api<{ manifest: PluginManifest; code: string }>(`plugins/${encodeURIComponent(id)}`);
  getHost().load(manifest, code, granted);
}

let started = false;
export function startPlugins() {
  if (started || typeof window === "undefined") return;
  started = true;
  const enabled = readEnabled();
  usePlugins.setState({ enabled });
  for (const [id, granted] of Object.entries(enabled)) void loadPlugin(id, granted).catch(() => undefined);
  window.addEventListener("openfy:trackchange", (e) => {
    const t = (e as CustomEvent).detail as ReturnType<typeof currentTrack>;
    host?.emit("trackChange", t ? { id: t.id, title: t.title, artist: t.artist, album: t.album ?? null, durationMs: t.durationMs, bpm: t.bpm ?? null } : null);
  });
  let last = usePlayer.getState().status;
  usePlayer.subscribe((s) => {
    if (s.status !== last) {
      last = s.status;
      host?.emit("stateChange", { status: s.status });
    }
  });
}
