# Plugins

Plugins extend OpenFy in the listener's browser. They are deliberately **powerless by default**.

## Security model
- Each plugin runs in a hidden `<iframe sandbox="allow-scripts">`: an *opaque origin* with no access to OpenFy's DOM, cookies, `localStorage`, IndexedDB or authenticated API.
- The iframe document has `Content-Security-Policy: default-src 'none'` — **no network access at all**.
- The only channel is `postMessage`. The host (`packages/plugins/src/index.ts`) checks **every call** against the permissions the user granted in *Settings → Plugins*. A plugin can request permissions; it can't grant them to itself.
- Storage is namespaced per plugin and capped at 64 KB.

## Permissions
| Permission | Allows |
|---|---|
| `player:read` | `openfy.player.getState()`, events `trackChange`, `stateChange` |
| `player:control` | `play`, `pause`, `next`, `previous`, `setVolume` |
| `ui:notify` | `openfy.ui.notify(text)` (shown as a toast, ≤ 200 chars) |
| `ui:commands` | `openfy.commands.register(id, label, fn)` — shown in the plugin palette (press **P**) |
| `catalog:read` | `openfy.catalog.search(q)` — public catalog fields only |
| `storage` | `openfy.storage.get(key)` / `set(key, value)` |

## Writing a plugin
Create `plugins/<name>/manifest.json` and `plugins/<name>/index.js`:

```json
{
  "id": "yourname.bpm-alert",
  "name": "BPM Alert",
  "version": "1.0.0",
  "description": "Notifies you when a track is faster than 150 BPM.",
  "author": "You",
  "license": "AGPL-3.0-only",
  "permissions": ["player:read", "ui:notify"]
}
```

```js
openfy.on("trackChange", (track) => {
  if (track?.bpm > 150) openfy.ui.notify(`${track.title} is ${Math.round(track.bpm)} BPM — hold on!`);
});
```

All `openfy.*` calls return Promises. The server discovers plugins from `/plugins` (override with `PLUGINS_DIR`); manifests are validated (`manifestSchema`). See the three bundled examples: **Sleep Timer**, **Listening Journal**, **Now Playing Toasts**.

## Limitations (current release)
Plugins can't add UI panels yet (only commands and notifications), and there's no signing/marketplace — server operators decide which plugins are installed.
