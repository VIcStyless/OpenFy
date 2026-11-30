// SPDX-License-Identifier: AGPL-3.0-only
// Generative, original cover artwork. Deterministic per seed, so the same album always
// looks the same — and it is created by OpenFy, so there are no licensing concerns.

import { hashString, seededRandom } from "./format";

export type ArtKind = "album" | "artist" | "playlist" | "genre" | "mood" | "user";

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function generateCoverSvg(opts: { seed: string; kind: ArtKind; hue?: number; label?: string; size?: number }): string {
  const size = opts.size ?? 512;
  const rnd = seededRandom(hashString(`${opts.kind}:${opts.seed}`));
  const baseHue = opts.hue ?? Math.floor(rnd() * 360);
  const h2 = (baseHue + 30 + rnd() * 80) % 360;
  const h3 = (baseHue + 180 + rnd() * 40) % 360;
  const id = `g${hashString(opts.seed).toString(36)}`;
  const style = Math.floor(rnd() * 4);
  const shapes: string[] = [];

  if (opts.kind === "artist" || opts.kind === "user") {
    // Portrait-ish orbs
    for (let i = 0; i < 5; i++) {
      const r = 80 + rnd() * 160;
      shapes.push(
        `<circle cx="${(rnd() * size).toFixed(1)}" cy="${(rnd() * size).toFixed(1)}" r="${r.toFixed(1)}" fill="hsl(${(baseHue + i * 25) % 360} 80% ${50 + rnd() * 20}%)" opacity="${(0.35 + rnd() * 0.4).toFixed(2)}" filter="url(#${id}b)"/>`,
      );
    }
  } else if (style === 0) {
    // Concentric rings
    const cx = size * (0.3 + rnd() * 0.4);
    const cy = size * (0.3 + rnd() * 0.4);
    for (let i = 12; i > 0; i--) {
      shapes.push(
        `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(i * size * 0.07).toFixed(1)}" fill="none" stroke="hsl(${(baseHue + i * 12) % 360} 85% ${55 + (i % 3) * 8}%)" stroke-width="${(2 + rnd() * 6).toFixed(1)}" opacity="${(0.25 + (i / 12) * 0.6).toFixed(2)}"/>`,
      );
    }
  } else if (style === 1) {
    // Waveform bars
    const n = 28;
    for (let i = 0; i < n; i++) {
      const hgt = size * (0.1 + Math.abs(Math.sin(i * 0.5 + rnd() * 2)) * 0.6);
      shapes.push(
        `<rect x="${((i / n) * size + 2).toFixed(1)}" y="${((size - hgt) / 2).toFixed(1)}" width="${(size / n - 6).toFixed(1)}" height="${hgt.toFixed(1)}" rx="6" fill="hsl(${(baseHue + i * 4) % 360} 90% ${60 + rnd() * 15}%)" opacity="0.85"/>`,
      );
    }
  } else if (style === 2) {
    // Diagonal stripes / horizon
    for (let i = 0; i < 9; i++) {
      const y = size * (0.45 + i * 0.065);
      shapes.push(`<rect x="0" y="${y.toFixed(1)}" width="${size}" height="${(4 + i * 2.2).toFixed(1)}" fill="hsl(${h3} 90% 65%)" opacity="${(0.15 + i * 0.08).toFixed(2)}"/>`);
    }
    shapes.push(`<circle cx="${size / 2}" cy="${size * 0.45}" r="${size * 0.24}" fill="url(#${id}s)"/>`);
  } else {
    // Blobs
    for (let i = 0; i < 4; i++) {
      const pts = Array.from({ length: 6 }, (_, k) => {
        const a = (k / 6) * Math.PI * 2;
        const rr = size * (0.15 + rnd() * 0.2);
        const cx = size * (0.2 + rnd() * 0.6);
        const cy = size * (0.2 + rnd() * 0.6);
        return `${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`;
      });
      shapes.push(`<polygon points="${pts.join(" ")}" fill="hsl(${(baseHue + i * 40) % 360} 85% 60%)" opacity="0.55" filter="url(#${id}b)"/>`);
    }
  }

  const label = opts.label
    ? `<text x="28" y="${size - 32}" font-family="Geist, Inter, system-ui, sans-serif" font-size="${opts.label.length > 18 ? 30 : 40}" font-weight="700" fill="#fff" opacity="0.92" letter-spacing="-1">${esc(opts.label.slice(0, 28))}</text>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
<defs>
<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${baseHue} 70% 22%)"/><stop offset="1" stop-color="hsl(${h2} 75% 12%)"/></linearGradient>
<linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${h3} 95% 70%)"/><stop offset="1" stop-color="hsl(${baseHue} 90% 55%)"/></linearGradient>
<filter id="${id}b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${opts.kind === "artist" || opts.kind === "user" ? 40 : 18}"/></filter>
<radialGradient id="${id}v" cx="0.5" cy="0.5" r="0.75"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/></radialGradient>
</defs>
<rect width="${size}" height="${size}" fill="url(#${id})"/>
${shapes.join("\n")}
<rect width="${size}" height="${size}" fill="url(#${id}v)"/>
${label}
</svg>`;
}
