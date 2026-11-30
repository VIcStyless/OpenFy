# Themes

Themes are JSON files in `/themes` (override the folder with `THEMES_DIR`). They're validated by `GET /api/v1/themes` and applied at runtime by setting CSS variables (`--ofy-*`) — every component reads its colours from these tokens.

```json
{
  "id": "aurora",
  "name": "Aurora",
  "author": "OpenFy contributors",
  "tokens": {
    "bg": "#060B0E", "surface": "#0D161A", "card": "#132026", "elevated": "#1A2A31",
    "fg": "#F2FBF9", "muted": "#8AA3A0", "accent": "#5EEAD4", "accent-2": "#A3E635",
    "accent-fg": "#04201C", "glow": "94 234 212"
  }
}
```

- Colours are `#RRGGBB`; `glow` is space-separated RGB used for translucent glows.
- `id` must be lowercase `[a-z0-9-]`.
- Themes are currently dark-only: several surfaces use white translucency overlays, so a light theme would need component changes (tracked in the roadmap).
- Check text contrast: `fg` on `bg` and `accent-fg` on `accent` should be ≥ 4.5:1.

Bundled: **Midnight** (default), **Aurora**, **Ember**, **Sakura Night**.
