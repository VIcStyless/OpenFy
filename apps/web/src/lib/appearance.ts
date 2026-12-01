// SPDX-License-Identifier: AGPL-3.0-only
// Appearance: theme tokens + custom accent + interface size, applied as CSS variables on <html>.
// The resolved result is cached in localStorage so the inline script in the root layout can apply
// it before the first paint (no flash of the default theme).
import { THEME_TOKENS, type ThemeDef, type UserSettings } from "@openfy/shared";

export interface ResolvedAppearance {
  vars: Partial<Record<(typeof THEME_TOKENS)[number], string>>;
  scheme: "dark" | "light";
  fontSize: string;
}

const STORAGE_KEY = "openfy:appearance";
const SIZES: Record<UserSettings["density"], string> = { compact: "93.75%", default: "", large: "106.25%" };

const hexToRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Relative luminance (WCAG). */
function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** Text color that reads best on `bg`: near-black or white. */
export const readableOn = (bg: string) => (contrast(bg, "#0b0716") >= contrast(bg, "#ffffff") ? "#0b0716" : "#ffffff");

export function resolveAppearance(theme: ThemeDef | null, accent: string | null, density: UserSettings["density"]): ResolvedAppearance {
  const vars: ResolvedAppearance["vars"] = { ...(theme?.tokens ?? {}) };
  if (accent && /^#[0-9a-fA-F]{6}$/.test(accent)) {
    vars.accent = accent;
    vars.glow = hexToRgb(accent).join(" ");
    vars["accent-fg"] = readableOn(accent);
  }
  return { vars, scheme: theme?.scheme ?? "dark", fontSize: SIZES[density] ?? "" };
}

export function applyAppearance(r: ResolvedAppearance) {
  const root = document.documentElement;
  for (const t of THEME_TOKENS) root.style.removeProperty(`--ofy-${t}`);
  for (const [k, v] of Object.entries(r.vars)) if (v) root.style.setProperty(`--ofy-${k}`, v);
  root.style.colorScheme = r.scheme;
  root.dataset.scheme = r.scheme;
  root.style.fontSize = r.fontSize;
  // Mobile browser chrome follows the theme.
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = r.vars.bg ?? "#09090D";
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(r)); } catch { /* storage unavailable */ }
}

/** Inline script for <head>: applies the cached appearance before the first paint. */
export const EARLY_APPEARANCE_SCRIPT = `try{var a=JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY)})||"null");if(a&&a.vars){var r=document.documentElement;for(var k in a.vars)r.style.setProperty("--ofy-"+k,a.vars[k]);r.style.colorScheme=a.scheme;r.dataset.scheme=a.scheme;if(a.fontSize)r.style.fontSize=a.fontSize}}catch(e){}`;

/** The theme a user's settings select (built-in, or their imported one). */
export function selectedTheme(settings: Pick<UserSettings, "theme" | "customTheme">, themes: ThemeDef[]): ThemeDef | null {
  if (settings.theme === "custom" && settings.customTheme) return settings.customTheme;
  return themes.find((t) => t.id === settings.theme) ?? themes.find((t) => t.id === "midnight") ?? null;
}

/** A downloadable theme file for what's on screen (accent applied). */
export function exportTheme(theme: ThemeDef | null, accent: string | null): ThemeDef {
  const r = resolveAppearance(theme, accent, "default");
  const base = theme ?? { id: "midnight", name: "Midnight", author: "OpenFy contributors", tokens: {} as ThemeDef["tokens"] };
  const custom = !!accent && accent !== base.tokens.accent;
  return {
    id: custom ? `${base.id}-custom`.slice(0, 32) : base.id,
    name: custom ? `${base.name} (custom)` : base.name,
    author: base.author,
    scheme: r.scheme,
    tokens: { ...base.tokens, ...r.vars } as ThemeDef["tokens"],
  };
}
