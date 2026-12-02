"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// A shareable recap card (1080×1350 PNG) drawn on the device from the listener's real Wrapped
// numbers. Only text and gradients — no third-party artwork — so the image is never "tainted" and
// nothing leaves the device unless the listener shares it.

export interface RecapData {
  label: string;
  minutes: number;
  plays: number;
  topArtist: string | null;
  topTracks: { title: string; artist: string }[];
  genre: string | null;
  persona: string;
  discoveries: number;
  streak: number;
  host: string;
}

const W = 1080;
const H = 1350;

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

export async function drawRecapCard(d: RecapData): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const font = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
  await document.fonts?.ready.catch(() => undefined);

  // Background: deep night with violet and cyan glows (OpenFy's palette).
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#1b1030");
  bg.addColorStop(0.55, "#0d0d16");
  bg.addColorStop(1, "#07121a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = (x: number, y: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "transparent");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
  glow(160, 120, 620, "rgba(169,115,252,0.55)");
  glow(980, 1150, 560, "rgba(34,211,238,0.30)");

  // Mark: a violet disc with three arcs, then the wordmark.
  ctx.save();
  ctx.translate(96, 92);
  ctx.fillStyle = "#a973fc";
  ctx.beginPath();
  ctx.arc(28, 28, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineCap = "round";
  [[10, 20, 47, 25, 5.6], [12.6, 30, 43, 33, 4.9], [14.5, 38, 39, 41, 4.2]].forEach(([x1, y1, x2, y2, w]) => {
    ctx.lineWidth = w!;
    ctx.beginPath();
    ctx.moveTo(x1!, y1!);
    ctx.quadraticCurveTo(28, y1! - 7, x2!, y2!);
    ctx.stroke();
  });
  ctx.restore();
  ctx.fillStyle = "#fff";
  ctx.font = `800 40px ${font}`;
  ctx.fillText("OpenFy", 170, 134);

  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = `600 30px ${font}`;
  ctx.fillText(d.label.toUpperCase(), 96, 250);

  // Minutes, big.
  ctx.fillStyle = "#fff";
  ctx.font = `900 190px ${font}`;
  ctx.fillText(d.minutes.toLocaleString("en"), 90, 440);
  ctx.font = `600 40px ${font}`;
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillText(`minutes of music · ${d.plays.toLocaleString("en")} plays`, 96, 500);

  // Top artist.
  let y = 610;
  if (d.topArtist) {
    ctx.fillStyle = "#c4a6ff";
    ctx.font = `700 28px ${font}`;
    ctx.fillText("TOP ARTIST", 96, y);
    ctx.fillStyle = "#fff";
    ctx.font = `900 72px ${font}`;
    ctx.fillText(fit(ctx, d.topArtist, W - 192), 96, y + 80);
    y += 150;
  }

  // Top songs.
  if (d.topTracks.length) {
    ctx.fillStyle = "#7ee8f5";
    ctx.font = `700 28px ${font}`;
    ctx.fillText("TOP SONGS", 96, y);
    y += 22;
    d.topTracks.slice(0, 5).forEach((t, i) => {
      y += 62;
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.font = `800 40px ${font}`;
      ctx.fillText(String(i + 1), 96, y);
      ctx.fillStyle = "#fff";
      ctx.font = `700 38px ${font}`;
      const title = fit(ctx, t.title, 560);
      const titleWidth = ctx.measureText(title).width; // measured in the title's own font
      ctx.fillText(title, 150, y);
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.font = `500 30px ${font}`;
      const room = W - 96 - (150 + titleWidth + 20);
      if (room > 80) ctx.fillText(fit(ctx, t.artist, room), 150 + titleWidth + 20, y);
    });
  }

  // Chips.
  const chips = [d.persona, d.genre ? `Mostly ${d.genre}` : null, d.discoveries ? `${d.discoveries} new ${d.discoveries === 1 ? "discovery" : "discoveries"}` : null, d.streak > 1 ? `${d.streak}-day streak` : null].filter((c): c is string => !!c);
  let x = 96;
  const cy = H - 190;
  ctx.font = `700 30px ${font}`;
  for (const c of chips) {
    const w = ctx.measureText(c).width + 48;
    if (x + w > W - 96) break;
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.roundRect(x, cy, w, 64, 32);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(c, x + 24, cy + 43);
    x += w + 16;
  }

  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = `500 26px ${font}`;
  ctx.fillText(`Made with OpenFy · ${d.host}`, 96, H - 70);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't draw the card"))), "image/png"));
}

/** Shares the card with the system share sheet when it accepts files, downloads it otherwise. */
export async function shareRecapCard(blob: Blob, name: string): Promise<"shared" | "downloaded"> {
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "My OpenFy recap" }); return "shared"; } catch { /* cancelled: fall through to download */ }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}
