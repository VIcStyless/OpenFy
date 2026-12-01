// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy plugin runtime.
//
// Security model
// • Each plugin runs inside a hidden <iframe sandbox="allow-scripts"> → opaque origin: no cookies,
//   no access to the OpenFy DOM, localStorage, IndexedDB, or authenticated API calls.
// • The iframe document carries a CSP with `default-src 'none'` → no network at all.
// • The only channel is postMessage. Every call is checked against the permissions the user
//   granted to that plugin *in the host*, so a plugin cannot escalate by itself.
// • Plugin storage is namespaced and size-limited.

import { z } from "zod";

export const PLUGIN_PERMISSIONS = {
  "player:read": "See what is playing and react to track changes",
  "player:control": "Play, pause, skip and change volume",
  "ui:notify": "Show notifications",
  "ui:commands": "Add commands to the plugin menu",
  "catalog:read": "Search the public OpenFy catalog",
  storage: "Store up to 64 KB of its own data on this device",
} as const;
export type PluginPermission = keyof typeof PLUGIN_PERMISSIONS;

export const manifestSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9.-]{2,63}$/),
  name: z.string().min(1).max(60),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  description: z.string().max(300),
  author: z.string().max(80),
  license: z.string().max(40),
  permissions: z.array(z.enum(Object.keys(PLUGIN_PERMISSIONS) as [PluginPermission, ...PluginPermission[]])).max(10),
  homepage: z.string().url().optional(),
});
export type PluginManifest = z.infer<typeof manifestSchema>;

/** Which permission each host method requires. Anything not listed is rejected. */
export const METHOD_PERMISSIONS: Record<string, PluginPermission> = {
  "player.getState": "player:read",
  "player.play": "player:control",
  "player.pause": "player:control",
  "player.next": "player:control",
  "player.previous": "player:control",
  "player.setVolume": "player:control",
  "ui.notify": "ui:notify",
  "commands.register": "ui:commands",
  "catalog.search": "catalog:read",
  "storage.get": "storage",
  "storage.set": "storage",
};

export const EVENT_PERMISSIONS: Record<string, PluginPermission> = {
  trackChange: "player:read",
  stateChange: "player:read",
};

export interface PlayerSnapshot {
  track: { id: string; title: string; artist: string; album: string | null; durationMs: number; bpm: number | null } | null;
  playing: boolean;
  positionMs: number;
  volume: number;
}

export interface HostHandlers {
  getPlayerState(): PlayerSnapshot;
  play(): void;
  pause(): void;
  next(): void;
  previous(): void;
  setVolume(v: number): void;
  notify(pluginName: string, text: string): void;
  registerCommand(pluginId: string, cmd: { id: string; label: string }): void;
  searchCatalog(q: string): Promise<unknown>;
}

const STORAGE_LIMIT = 64 * 1024;

/** The SDK injected into every plugin sandbox, exposing the `openfy` global. */
const SDK = `
(() => {
  let seq = 0; const pending = new Map(); const handlers = new Map(); const commands = new Map();
  const call = (method, ...args) => new Promise((resolve, reject) => {
    const id = ++seq; pending.set(id, { resolve, reject });
    parent.postMessage({ __openfy: 1, type: "call", id, method, args }, "*");
  });
  addEventListener("message", (e) => {
    const m = e.data; if (!m || m.__openfy !== 1 || e.source !== parent) return;
    if (m.type === "result") { const p = pending.get(m.id); if (!p) return; pending.delete(m.id); m.error ? p.reject(new Error(m.error)) : p.resolve(m.value); }
    else if (m.type === "event") (handlers.get(m.event) || []).forEach((fn) => { try { fn(m.payload); } catch (err) { console.error(err); } });
    else if (m.type === "command") { const fn = commands.get(m.id); if (fn) try { fn(); } catch (err) { console.error(err); } }
  });
  const api = {
    player: {
      getState: () => call("player.getState"), play: () => call("player.play"), pause: () => call("player.pause"),
      next: () => call("player.next"), previous: () => call("player.previous"), setVolume: (v) => call("player.setVolume", v),
    },
    ui: { notify: (text) => call("ui.notify", String(text)) },
    commands: { register: (id, label, fn) => { commands.set(id, fn); return call("commands.register", { id, label }); } },
    catalog: { search: (q) => call("catalog.search", String(q)) },
    storage: { get: (k) => call("storage.get", String(k)), set: (k, v) => call("storage.set", String(k), v) },
    on: (event, fn) => { if (!handlers.has(event)) handlers.set(event, []); handlers.get(event).push(fn); call("events.subscribe", event).catch(() => {}); },
  };
  Object.freeze(api.player); Object.freeze(api.ui); Object.freeze(api.commands); Object.freeze(api.catalog); Object.freeze(api.storage);
  self.openfy = Object.freeze(api);
})();
`;

export function buildSandboxDocument(code: string): string {
  const safe = (s: string) => s.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'">
</head><body><script>${SDK}</script><script>"use strict";\n${safe(code)}\n</script></body></html>`;
}

interface Loaded {
  manifest: PluginManifest;
  frame: HTMLIFrameElement;
  granted: Set<PluginPermission>;
  subscriptions: Set<string>;
}

export class PluginHost {
  private plugins = new Map<string, Loaded>();
  private onMessage = (e: MessageEvent) => this.handle(e);

  constructor(private handlers: HostHandlers, private storage: Storage | null = typeof localStorage !== "undefined" ? localStorage : null) {
    window.addEventListener("message", this.onMessage);
  }

  /** Loads a plugin with the subset of its requested permissions that the user granted. */
  load(manifest: PluginManifest, code: string, granted: PluginPermission[]) {
    this.unload(manifest.id);
    const parsed = manifestSchema.parse(manifest);
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("tabindex", "-1");
    frame.title = `plugin:${parsed.id}`;
    frame.style.cssText = "position:absolute;width:0;height:0;border:0;visibility:hidden";
    frame.srcdoc = buildSandboxDocument(code);
    document.body.appendChild(frame);
    this.plugins.set(parsed.id, {
      manifest: parsed,
      frame,
      granted: new Set(granted.filter((p) => parsed.permissions.includes(p))),
      subscriptions: new Set(),
    });
  }

  unload(id: string) {
    const p = this.plugins.get(id);
    if (!p) return;
    p.frame.remove();
    this.plugins.delete(id);
  }

  loaded() { return [...this.plugins.values()].map((p) => p.manifest); }

  /** Broadcasts an event to plugins that subscribed and hold the needed permission. */
  emit(event: keyof typeof EVENT_PERMISSIONS, payload: unknown) {
    const perm = EVENT_PERMISSIONS[event];
    for (const p of this.plugins.values()) {
      if (!perm || !p.granted.has(perm) || !p.subscriptions.has(event)) continue;
      p.frame.contentWindow?.postMessage({ __openfy: 1, type: "event", event, payload }, "*");
    }
  }

  runCommand(pluginId: string, commandId: string) {
    this.plugins.get(pluginId)?.frame.contentWindow?.postMessage({ __openfy: 1, type: "command", id: commandId }, "*");
  }

  destroy() {
    window.removeEventListener("message", this.onMessage);
    for (const id of [...this.plugins.keys()]) this.unload(id);
  }

  private findBySource(source: MessageEventSource | null): Loaded | undefined {
    for (const p of this.plugins.values()) if (p.frame.contentWindow === source) return p;
    return undefined;
  }

  private async handle(e: MessageEvent) {
    const msg = e.data as { __openfy?: number; type?: string; id?: number; method?: string; args?: unknown[] };
    if (!msg || msg.__openfy !== 1 || msg.type !== "call") return;
    const plugin = this.findBySource(e.source);
    if (!plugin) return; // not one of ours
    const reply = (value: unknown, error?: string) =>
      plugin.frame.contentWindow?.postMessage({ __openfy: 1, type: "result", id: msg.id, value, error }, "*");
    try {
      reply(await this.dispatch(plugin, String(msg.method), Array.isArray(msg.args) ? msg.args : []));
    } catch (err) {
      reply(undefined, err instanceof Error ? err.message : "Plugin call failed");
    }
  }

  private async dispatch(p: Loaded, method: string, args: unknown[]): Promise<unknown> {
    if (method === "events.subscribe") {
      const ev = String(args[0]);
      const perm = EVENT_PERMISSIONS[ev];
      if (!perm) throw new Error(`Unknown event ${ev}`);
      if (!p.granted.has(perm)) throw new Error(`Permission "${perm}" not granted`);
      p.subscriptions.add(ev);
      // Deliver the current value right away, so a plugin that starts mid-song is in sync
      // instead of waiting for the next change.
      const now = this.handlers.getPlayerState();
      const initial = ev === "trackChange" ? now.track : ev === "stateChange" ? { status: now.playing ? "playing" : "paused" } : undefined;
      if (initial) queueMicrotask(() => p.frame.contentWindow?.postMessage({ __openfy: 1, type: "event", event: ev, payload: initial }, "*"));
      return true;
    }
    const perm = METHOD_PERMISSIONS[method];
    if (!perm) throw new Error(`Unknown method ${method}`);
    if (!p.granted.has(perm)) throw new Error(`Permission "${perm}" not granted`);
    const h = this.handlers;
    switch (method) {
      case "player.getState": return h.getPlayerState();
      case "player.play": return h.play();
      case "player.pause": return h.pause();
      case "player.next": return h.next();
      case "player.previous": return h.previous();
      case "player.setVolume": return h.setVolume(Math.max(0, Math.min(1, Number(args[0]) || 0)));
      case "ui.notify": return h.notify(p.manifest.name, String(args[0] ?? "").slice(0, 200));
      case "commands.register": {
        const c = args[0] as { id?: unknown; label?: unknown };
        return h.registerCommand(p.manifest.id, { id: String(c?.id ?? "").slice(0, 40), label: String(c?.label ?? "").slice(0, 60) });
      }
      case "catalog.search": return h.searchCatalog(String(args[0] ?? "").slice(0, 100));
      case "storage.get": return this.readStore(p.manifest.id)[String(args[0])] ?? null;
      case "storage.set": {
        const store = this.readStore(p.manifest.id);
        store[String(args[0]).slice(0, 100)] = args[1];
        const json = JSON.stringify(store);
        if (json.length > STORAGE_LIMIT) throw new Error("Plugin storage quota exceeded (64 KB)");
        this.storage?.setItem(`openfy:plugin:${p.manifest.id}`, json);
        return true;
      }
    }
    throw new Error(`Unhandled method ${method}`);
  }

  private readStore(id: string): Record<string, unknown> {
    try { return JSON.parse(this.storage?.getItem(`openfy:plugin:${id}`) ?? "{}") as Record<string, unknown>; } catch { return {}; }
  }
}
