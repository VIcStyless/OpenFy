"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// A QR code drawn as SVG on the device (no network): dark modules on white with a quiet zone, so
// any phone camera can read it on dark and light themes alike.
import { useMemo } from "react";
import { encode } from "uqr";

export function QrCode({ value, size = 220, label }: { value: string; size?: number; label: string }) {
  const { n, path } = useMemo(() => {
    const { data } = encode(value, { ecc: "M", border: 2 });
    let d = "";
    data.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x} ${y}h1v1h-1z`; }));
    return { n: data.length, path: d };
  }, [value]);
  return (
    <svg viewBox={`0 0 ${n} ${n}`} width={size} height={size} shapeRendering="crispEdges" role="img" aria-label={label} className="rounded-xl">
      <rect width={n} height={n} fill="#fff" />
      <path d={path} fill="#0b0b10" />
    </svg>
  );
}
