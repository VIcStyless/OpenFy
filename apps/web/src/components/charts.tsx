"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Lightweight SVG charts. Single-series, one accent hue for magnitude, thin rounded marks with
// 2px gaps, recessive axes, hover tooltips, and a screen-reader table for every chart.

import { useState } from "react";
import { cn } from "./ui";

interface Datum { label: string; value: number; display?: string }

function Tooltip({ x, y, children }: { x: number | string; y: number; children: React.ReactNode }) {
  return (
    <div className="hairline pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-elevated px-2.5 py-1.5 text-xs shadow-xl" style={{ left: x, top: y - 8 }}>
      {children}
    </div>
  );
}

function SrTable({ data, caption }: { data: Datum[]; caption: string }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <tbody>{data.map((d) => <tr key={d.label}><th scope="row">{d.label}</th><td>{d.display ?? d.value}</td></tr>)}</tbody>
    </table>
  );
}

/** Vertical columns (time series or hour-of-day). */
export function Columns({ data, height = 160, caption, xTicks, className }: { data: Datum[]; height?: number; caption: string; xTicks?: (d: Datum, i: number) => string | null; className?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const n = data.length || 1;
  return (
    <figure className={cn("relative", className)} aria-label={caption}>
      <div className="relative" style={{ height }} onMouseLeave={() => setHover(null)}>
        {/* recessive gridlines */}
        {[0.5, 1].map((f) => <div key={f} className="absolute inset-x-0 border-t border-dashed border-white/[0.06]" style={{ bottom: `${f * 100}%` }} />)}
        <div className="absolute inset-0 flex items-end" style={{ gap: 2 }}>
          {data.map((d, i) => (
            <div key={d.label} className="relative flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)}>
              <div
                className={cn("w-full rounded-t-[4px] transition-colors", hover === i ? "bg-accent" : "bg-accent/70")}
                style={{ height: `${Math.max(d.value > 0 ? 2 : 0, (d.value / max) * 100)}%` }}
              />
            </div>
          ))}
        </div>
        {hover != null && data[hover] && (
          <Tooltip x={`${((hover + 0.5) / n) * 100}%`} y={0}>
            <span className="text-muted">{data[hover].label}</span> · <span className="font-semibold">{data[hover].display ?? data[hover].value}</span>
          </Tooltip>
        )}
      </div>
      {xTicks && (
        <div className="relative mt-1.5 h-4 text-[10px] text-muted">
          {data.map((d, i) => { const t = xTicks(d, i); return t ? <span key={d.label} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${((i + 0.5) / n) * 100}%` }}>{t}</span> : null; })}
        </div>
      )}
      <SrTable data={data} caption={caption} />
    </figure>
  );
}

/** Horizontal share bars with direct value labels (genres, moods). */
export function ShareBars({ data, caption }: { data: Datum[]; caption: string }) {
  const max = Math.max(1e-9, ...data.map((d) => d.value));
  return (
    <figure aria-label={caption} className="space-y-2.5">
      {data.map((d) => (
        <div key={d.label} className="group space-y-1" title={`${d.label}: ${d.display ?? d.value}`}>
          <div className="flex justify-between text-xs"><span className="font-medium text-fg">{d.label}</span><span className="tabular-nums text-muted">{d.display ?? d.value}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="h-full rounded-full bg-accent/80 transition-all group-hover:bg-accent" style={{ width: `${(d.value / max) * 100}%` }} />
          </div>
        </div>
      ))}
      <SrTable data={data} caption={caption} />
    </figure>
  );
}

/** Radar for the DNA audio-feature profile (values 0..1). */
export function Radar({ data, size = 260, caption }: { data: Datum[]; size?: number; caption: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const c = size / 2, r = size / 2 - 34, n = data.length;
  const pt = (i: number, v: number) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return [c + Math.cos(a) * r * v, c + Math.sin(a) * r * v] as const;
  };
  const poly = data.map((d, i) => pt(i, Math.max(0.02, Math.min(1, d.value))).join(",")).join(" ");
  return (
    <figure aria-label={caption} className="relative mx-auto" style={{ width: size, maxWidth: "100%" }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full overflow-visible">
        {[0.25, 0.5, 0.75, 1].map((f) => <polygon key={f} points={data.map((_, i) => pt(i, f).join(",")).join(" ")} fill="none" stroke="currentColor" className="text-white/[0.08]" />)}
        {data.map((_, i) => { const [x, y] = pt(i, 1); return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="currentColor" className="text-white/[0.06]" />; })}
        <polygon points={poly} fill="var(--ofy-accent)" fillOpacity={0.22} stroke="var(--ofy-accent)" strokeWidth={2} strokeLinejoin="round" />
        {data.map((d, i) => {
          const [x, y] = pt(i, Math.max(0.02, d.value));
          const [lx, ly] = pt(i, 1.2);
          return (
            <g key={d.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <circle cx={x} cy={y} r={14} fill="transparent" />
              <circle cx={x} cy={y} r={hover === i ? 6 : 4} fill="var(--ofy-accent)" stroke="var(--ofy-card)" strokeWidth={2} />
              <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" className="fill-[var(--ofy-muted)] text-[11px]">{d.label}</text>
            </g>
          );
        })}
      </svg>
      {hover != null && data[hover] && (() => { const [x, y] = pt(hover, data[hover].value); return <Tooltip x={`${(x / size) * 100}%`} y={(y / size) * (size)}>{data[hover].label}: <span className="font-semibold">{data[hover].display ?? Math.round(data[hover].value * 100) + "%"}</span></Tooltip>; })()}
      <SrTable data={data.map((d) => ({ ...d, display: d.display ?? `${Math.round(d.value * 100)}%` }))} caption={caption} />
    </figure>
  );
}
