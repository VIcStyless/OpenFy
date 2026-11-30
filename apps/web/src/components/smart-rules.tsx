"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy Smart Playlists — rule builder UI.

import { GENRES, MOODS, type SmartField, type SmartOp, type SmartPlaylistRules, type SmartRule } from "@openfy/shared";
import { Plus, Trash2 } from "lucide-react";
import { Button, IconButton, Select } from "./ui";

const FIELDS: { id: SmartField; label: string; kind: "genre" | "mood" | "number" | "bool" | "text" | "key"; min?: number; max?: number; step?: number }[] = [
  { id: "genre", label: "Genre", kind: "genre" },
  { id: "mood", label: "Mood", kind: "mood" },
  { id: "bpm", label: "BPM", kind: "number", min: 40, max: 220, step: 1 },
  { id: "energy", label: "Energy (0–1)", kind: "number", min: 0, max: 1, step: 0.05 },
  { id: "valence", label: "Positivity (0–1)", kind: "number", min: 0, max: 1, step: 0.05 },
  { id: "danceability", label: "Danceability (0–1)", kind: "number", min: 0, max: 1, step: 0.05 },
  { id: "releaseYear", label: "Release year", kind: "number", min: 1900, max: 2100, step: 1 },
  { id: "durationMs", label: "Duration (ms)", kind: "number", min: 0, max: 3_600_000, step: 1000 },
  { id: "playCount", label: "Plays", kind: "number", min: 0, max: 1e9, step: 1 },
  { id: "artist", label: "Artist name", kind: "text" },
  { id: "camelotKey", label: "Key (Camelot, e.g. 8A)", kind: "key" },
  { id: "liked", label: "Liked by me", kind: "bool" },
];

const OPS: Record<string, { id: SmartOp; label: string }[]> = {
  genre: [{ id: "is", label: "is" }, { id: "isNot", label: "is not" }],
  mood: [{ id: "is", label: "includes" }, { id: "isNot", label: "excludes" }],
  number: [{ id: "gte", label: "at least" }, { id: "lte", label: "at most" }, { id: "between", label: "between" }],
  text: [{ id: "contains", label: "contains" }, { id: "is", label: "is" }],
  key: [{ id: "is", label: "is" }],
  bool: [{ id: "is", label: "is" }],
};

const defaultValue = (field: SmartField): SmartRule["value"] => {
  const f = FIELDS.find((x) => x.id === field)!;
  if (f.kind === "genre") return GENRES[0].slug;
  if (f.kind === "mood") return MOODS[0].slug;
  if (f.kind === "bool") return true;
  if (f.kind === "number") return f.id === "bpm" ? 100 : f.id === "releaseYear" ? 2024 : f.max === 1 ? 0.5 : 0;
  return "";
};

export const DEFAULT_RULES: SmartPlaylistRules = { match: "all", rules: [{ field: "genre", op: "is", value: "synthwave" }], limit: 50, sort: "popular" };

export function SmartRulesEditor({ value, onChange }: { value: SmartPlaylistRules; onChange: (v: SmartPlaylistRules) => void }) {
  const setRule = (i: number, r: SmartRule) => onChange({ ...value, rules: value.rules.map((x, j) => (j === i ? r : x)) });
  const input = "h-10 w-full rounded-xl bg-white/[0.06] px-3 text-sm outline-none ring-1 ring-line focus:ring-accent";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>Include tracks that match</span>
        <select aria-label="Match mode" className="h-9 rounded-lg bg-white/[0.06] px-2 ring-1 ring-line [&>option]:bg-surface" value={value.match} onChange={(e) => onChange({ ...value, match: e.target.value as "all" | "any" })}>
          <option value="all">all</option>
          <option value="any">any</option>
        </select>
        <span>of these rules:</span>
      </div>
      <div className="space-y-2">
        {value.rules.map((r, i) => {
          const f = FIELDS.find((x) => x.id === r.field)!;
          return (
            <div key={i} className="grid grid-cols-[1fr_auto] gap-2 rounded-2xl bg-white/[0.03] p-2 sm:grid-cols-[10rem_8rem_1fr_auto]">
              <select aria-label="Field" className={input + " [&>option]:bg-surface"} value={r.field} onChange={(e) => { const field = e.target.value as SmartField; const kind = FIELDS.find((x) => x.id === field)!.kind; setRule(i, { field, op: OPS[kind]![0]!.id, value: defaultValue(field) }); }}>
                {FIELDS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
              <IconButton label="Remove rule" size="sm" className="sm:order-last" onClick={() => onChange({ ...value, rules: value.rules.filter((_, j) => j !== i) })} disabled={value.rules.length === 1}><Trash2 className="size-4" /></IconButton>
              <select aria-label="Operator" className={input + " [&>option]:bg-surface"} value={r.op} onChange={(e) => { const op = e.target.value as SmartOp; setRule(i, { ...r, op, value: op === "between" ? [Number(r.value) || 0, (Number(r.value) || 0) + (f.max === 1 ? 0.3 : 20)] : Array.isArray(r.value) ? r.value[0] : r.value }); }}>
                {OPS[f.kind]!.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              <div className="col-span-2 sm:col-span-1">
                {f.kind === "genre" || f.kind === "mood" ? (
                  <select aria-label="Value" className={input + " [&>option]:bg-surface"} value={String(r.value)} onChange={(e) => setRule(i, { ...r, value: e.target.value })}>
                    {(f.kind === "genre" ? GENRES : MOODS).map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}
                  </select>
                ) : f.kind === "bool" ? (
                  <select aria-label="Value" className={input + " [&>option]:bg-surface"} value={String(r.value)} onChange={(e) => setRule(i, { ...r, value: e.target.value === "true" })}>
                    <option value="true">Yes</option><option value="false">No</option>
                  </select>
                ) : f.kind === "number" && r.op === "between" && Array.isArray(r.value) ? (
                  <div className="flex items-center gap-2">
                    <input aria-label="From" type="number" className={input} min={f.min} max={f.max} step={f.step} value={r.value[0]} onChange={(e) => setRule(i, { ...r, value: [Number(e.target.value), (r.value as [number, number])[1]] })} />
                    <span className="text-muted">–</span>
                    <input aria-label="To" type="number" className={input} min={f.min} max={f.max} step={f.step} value={r.value[1]} onChange={(e) => setRule(i, { ...r, value: [(r.value as [number, number])[0], Number(e.target.value)] })} />
                  </div>
                ) : f.kind === "number" ? (
                  <input aria-label="Value" type="number" className={input} min={f.min} max={f.max} step={f.step} value={Number(r.value)} onChange={(e) => setRule(i, { ...r, value: Number(e.target.value) })} />
                ) : (
                  <input aria-label="Value" className={input} value={String(r.value)} maxLength={f.kind === "key" ? 3 : 100} placeholder={f.kind === "key" ? "8A" : "Name"} onChange={(e) => setRule(i, { ...r, value: f.kind === "key" ? e.target.value.toUpperCase() : e.target.value })} />
                )}
              </div>
            </div>
          );
        })}
      </div>
      <Button size="sm" variant="outline" icon={<Plus className="size-4" />} onClick={() => onChange({ ...value, rules: [...value.rules, { field: "energy", op: "gte", value: 0.5 }] })} disabled={value.rules.length >= 12}>Add rule</Button>
      <div className="grid grid-cols-2 gap-3">
        <Select label="Sort by" value={value.sort} onChange={(e) => onChange({ ...value, sort: e.target.value as SmartPlaylistRules["sort"] })}>
          <option value="popular">Most played</option><option value="newest">Newest</option><option value="energy">Energy</option><option value="bpm">BPM</option><option value="random">Shuffle (stable)</option>
        </Select>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted">Max tracks</span>
          <input type="number" min={1} max={500} value={value.limit} onChange={(e) => onChange({ ...value, limit: Math.max(1, Math.min(500, Number(e.target.value) || 1)) })} className={input + " h-11"} />
        </label>
      </div>
    </div>
  );
}
