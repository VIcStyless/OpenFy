"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import { genreSlug, hashString, WORLD_GENRES, type ArtistDTO } from "@openfy/shared";
import { Dna, Radio as RadioIcon } from "lucide-react";
import { Cover, PageHeader, Section, Skeleton, cn } from "@/components/ui";
import { EqBars } from "@/components/music";
import { useApi } from "@/lib/api";
import { usePlayer, type RadioSeed } from "@/lib/player";
import { useMe } from "@/lib/session";

export default function RadioPage() {
  const { me } = useMe();
  const { data } = useApi<{ genres: { slug: string; name: string; hue: number; trackCount: number }[]; moods: { slug: string; name: string; hue: number; trackCount: number }[]; artists: ArtistDTO[] }>("explore");
  const hasCatalog = !!data?.genres.some((g) => g.trackCount > 0);
  const radio = usePlayer((s) => s.radio);
  const playing = usePlayer((s) => s.status === "playing");
  const start = usePlayer((s) => s.startRadio);
  const Station = ({ seed, cover, hue }: { seed: RadioSeed; cover: string; hue?: number }) => {
    const active = radio?.type === seed.type && radio.id === seed.id;
    return (
      <button onClick={() => void start(seed)} className={cn("hairline group relative flex items-center gap-3 overflow-hidden rounded-2xl bg-card p-3 text-left transition hover:bg-elevated", active && "ring-2 ring-accent")}>
        <div className="relative size-14 shrink-0">
          <Cover src={cover} alt="" className="size-14" rounded="rounded-xl" />
          <span className="absolute inset-0 grid place-items-center rounded-xl bg-black/40 opacity-0 transition group-hover:opacity-100"><RadioIcon className="size-5" /></span>
        </div>
        <span className="min-w-0"><span className="block truncate font-semibold">{seed.label}</span><span className="flex items-center gap-2 text-xs text-muted">{active && playing ? <><EqBars /> On air</> : "Station"}</span></span>
        {hue != null && <span className="absolute -right-6 -top-6 size-16 rounded-full blur-2xl" style={{ background: `hsl(${hue} 80% 55% / .4)` }} />}
      </button>
    );
  };
  return (
    <div className="space-y-10 pt-2">
      <PageHeader eyebrow="OpenFy Radio" title="Endless stations">Pick a seed. OpenFy keeps the music flowing with tracks that fit, never repeating what you just heard.</PageHeader>
      {me && (
        <button onClick={() => void start({ type: "dna", id: "me", label: "Your DNA Radio" })} className="relative w-full overflow-hidden rounded-3xl bg-gradient-to-br from-accent via-accent/60 to-accent-2/60 p-6 text-left text-accent-fg transition hover:brightness-110 sm:p-8">
          <Dna className="absolute -right-6 -top-6 size-40 opacity-20" />
          <p className="text-xs font-bold uppercase tracking-[0.2em] opacity-80">Personal station</p>
          <h2 className="mt-1 text-3xl font-black">Your DNA Radio</h2>
          <p className="mt-1 max-w-md text-sm opacity-80">Built from your taste profile — familiar favourites mixed with new discoveries.</p>
        </button>
      )}
      <Section title="World stations" subtitle="World catalog">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {WORLD_GENRES.map((g) => <Station key={g} seed={{ type: "world-genre", id: genreSlug(g), label: `${g} Radio` }} cover={`/api/v1/art/genre/${genreSlug(g)}?hue=${hashString(g) % 360}`} hue={hashString(g) % 360} />)}
        </div>
      </Section>
      {!data && <Skeleton className="h-64" />}
      {data && hasCatalog && (
        <>
          <Section title="OpenFy genre stations"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{data.genres.map((g) => <Station key={g.slug} seed={{ type: "genre", id: g.slug, label: `${g.name} Radio` }} cover={`/api/v1/art/genre/${g.slug}?hue=${g.hue}`} hue={g.hue} />)}</div></Section>
          <Section title="OpenFy mood stations"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{data.moods.map((m) => <Station key={m.slug} seed={{ type: "mood", id: m.slug, label: `${m.name} Radio` }} cover={`/api/v1/art/mood/${m.slug}?hue=${m.hue}`} hue={m.hue} />)}</div></Section>
          <Section title="OpenFy artist stations"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{data.artists.map((a) => <Station key={a.id} seed={{ type: "artist", id: a.id, label: `${a.name} Radio` }} cover={a.imageUrl} />)}</div></Section>
        </>
      )}
    </div>
  );
}
