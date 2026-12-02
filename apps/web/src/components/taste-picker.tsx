"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// "What do you like?": genres and scenes a listener picks so their Daily Mix and picks start from
// real popular songs in those genres before they have listening history. Editable in Settings.
import { SCENES, YOUTUBE_GENRES } from "@openfy/shared";
import { Check, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { mutate } from "swr";
import { Button, cn } from "@/components/ui";
import { api } from "@/lib/api";
import { useMe } from "@/lib/session";
import { toast } from "@/lib/toast";

const SCENE_PICKS = ["phonk", "brazilian-funk", "techno", "house", "trap", "hardtekk", "drum-and-bass", "dubstep", "remixes", "dj-sets"];

export const TASTE_OPTIONS: { slug: string; name: string }[] = [
  ...YOUTUBE_GENRES.map((g) => ({ slug: g.slug, name: g.name })),
  ...SCENES.filter((s) => SCENE_PICKS.includes(s.slug) && !YOUTUBE_GENRES.some((g) => g.slug === s.slug)).map((s) => ({ slug: s.slug, name: s.name })),
];

const MAX = 8;

export function TastePicker({ compact, onSaved }: { compact?: boolean; onSaved?: () => void }) {
  const { me, mutate: mutateMe } = useMe();
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setPicked(me?.settings.favoriteGenres ?? []); }, [me?.settings.favoriteGenres]);
  const toggle = (slug: string) => setPicked((p) => (p.includes(slug) ? p.filter((x) => x !== slug) : p.length >= MAX ? p : [...p, slug]));
  const save = async () => {
    setBusy(true);
    try {
      await api("me/settings", { method: "PATCH", body: { favoriteGenres: picked } });
      await mutateMe();
      // Personal picks are rebuilt from the new genres.
      await mutate((k) => typeof k === "string" && k.startsWith("/api/v1/recommendations/for-you"));
      toast.success(picked.length ? "Saved — your picks now start from these genres" : "Saved");
      onSaved?.();
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const changed = JSON.stringify([...picked].sort()) !== JSON.stringify([...(me?.settings.favoriteGenres ?? [])].sort());
  return (
    <div className="space-y-4">
      {!compact && (
        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-accent"><Sparkles className="size-3.5" />Make it yours</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">What do you like to listen to?</h2>
          <p className="text-sm text-muted">Pick up to {MAX}. Your Daily Mix starts from popular songs in these genres until OpenFy learns from what you play.</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Genres and scenes">
        {TASTE_OPTIONS.map((o) => {
          const on = picked.includes(o.slug);
          return (
            <button key={o.slug} type="button" onClick={() => toggle(o.slug)} aria-pressed={on} disabled={!on && picked.length >= MAX}
              className={cn("inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition disabled:opacity-40", on ? "bg-accent text-accent-fg" : "bg-white/[0.06] text-fg/85 hover:bg-white/[0.12]")}>
              {on && <Check className="size-3.5" />}{o.name}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-3">
        <Button variant="primary" loading={busy} disabled={!changed} onClick={() => void save()}>{compact ? "Save genres" : "Start listening"}</Button>
        <span className="text-xs text-muted">{picked.length} of {MAX} picked</span>
      </div>
    </div>
  );
}
