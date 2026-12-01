# Themes

Themes are JSON files in `/themes` (override the folder with `THEMES_DIR`). They're validated by `GET /api/v1/themes` (schema: `themeSchema` in `packages/shared/src/schemas.ts`) and applied at runtime by setting CSS variables (`--ofy-*`) on `<html>` — every component reads its colours from these tokens. The last applied theme is cached in the browser and applied by an inline script before the first paint, so there is no flash of the default theme.

```json
{
  "id": "daylight",
  "name": "Daylight",
  "author": "OpenFy contributors",
  "scheme": "light",
  "tokens": {
    "bg": "#ECEEF4", "surface": "#FFFFFF", "card": "#F4F5F9", "elevated": "#FFFFFF", "line": "#14142B1A",
    "fg": "#14141C", "muted": "#5E6070", "accent": "#6D4AE8", "accent-2": "#0E8FB0", "accent-fg": "#FFFFFF",
    "danger": "#DC2626", "success": "#15803D", "glow": "109 74 232", "ink": "20 20 43"
  }
}
```

| Token | Required | Meaning |
|---|---|---|
| `bg`, `surface`, `card`, `elevated` | yes | Page background, main panels, cards, popovers |
| `fg`, `muted` | yes | Text and secondary text |
| `accent`, `accent-2`, `accent-fg` | yes | Brand colours and the text drawn on `accent` |
| `glow` | yes | `"R G B"` triplet for translucent glows and selection |
| `ink` | no (default `255 255 255`) | `"R G B"` base of translucent overlays, hover states and hairlines. White for dark themes; a near-black for light ones |
| `line` | no | Hairline borders (`#RRGGBBAA` allowed) |
| `danger`, `success` | no | Status colours (pick darker ones for light themes) |

- `scheme` is `"dark"` (default) or `"light"`; it sets the browser's `color-scheme` (form controls, scrollbars) and the mobile browser bar colour.
- Colours are `#RRGGBB` or `#RRGGBBAA`; `id` is lowercase `[a-z0-9-]`.
- Check contrast: `fg` on `bg` and `accent-fg` on `accent` should be ≥ 4.5:1.
- For components: translucent overlays use the `white/…` utilities, which follow `ink` (so they work on light themes). Use `snow` (always white) only for text drawn on artwork, photos or saturated gradients.

## Personal appearance

In **Settings → Appearance** every listener can pick a theme, override the accent colour (with a warning when it's hard to read on the theme), choose an interface size (compact, default, large — relative to the browser's own font size), **export** what's on screen as a theme file and **import** a theme file (validated with the same schema; stored in their account settings). To share a theme with everyone, open a pull request adding the JSON file to `/themes`.

Bundled: **Midnight** (default), **Aurora**, **Ember**, **Sakura Night** (dark) and **Daylight**, **Paper** (light).
