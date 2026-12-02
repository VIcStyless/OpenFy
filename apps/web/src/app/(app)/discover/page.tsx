"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Discover: underground and independent music by scene, rising artists and creators — from YouTube
// Music, Audius (when the listener has it on) and SoundCloud (when the server has API access).
import { SCENES, type WorldArtistDTO, type WorldTrackDTO } from "@openfy/shared";
import { Compass, Sparkles } from "lucide-react";
import Link from "next/link";
import { SoundCloudSetup } from "@/components/soundcloud";
import { Section, Shelf, Skeleton } from "@/components/ui";
import { PlayAll, WorldArtistCard, WorldTrackCard } from "@/components/world";
import { useApi } from "@/lib/api";
import { useProviders } from "@/lib/providers";
import { useSources } from "@/lib/sources";

function SceneTile({ slug, name, blurb, hue, i = 0 }: { slug: string; name: string; blurb: string; hue: number; i?: number }) {
  return (
    <Link href={`/discover/${slug}`} className="group relative isolate flex h-36 animate-rise flex-col justify-end overflow-hidden rounded-2xl p-4 text-snow ring-1 ring-white/10 transition duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-black/50" style={{ animationDelay: `${Math.min(i, 16) * 30}ms`, background: `radial-gradient(120% 90% at 100% 0%, hsl(${hue} 85% 55% / .85), transparent 60%), linear-gradient(160deg, hsl(${(hue + 30) % 360} 60% 22%), hsl(${hue} 50% 9%))` }}>
      <span aria-hidden className="absolute -right-6 -top-6 size-28 rounded-full opacity-40 blur-2xl transition duration-500 group-hover:scale-125 group-hover:opacity-70" style={{ background: `hsl(${hue} 90% 60%)` }} />
      <span className="text-lg font-black tracking-tight drop-shadow">{name}</span>
      <span className="line-clamp-2 text-xs text-snow/75">{blurb}</span>
    </Link>
  );
}

export default function DiscoverPage() {
  const src = useSources();
  const { soundcloud, ready } = useProviders();
  const home = useApi<{ underground: WorldTrackDTO[] }>(src.ready && src.audius ? `world/home?region=US&${src.param}` : null);
  const rising = useApi<{ artists: WorldArtistDTO[] }>(src.ready && src.audius ? `discover/rising?${src.param}` : null);
  const under = home.data?.underground ?? [];
  const ctx = { type: "world-chart", id: "underground", label: "Rising on Audius", href: "/discover" };
  return (
    <div className="space-y-12 pt-2">
      <header className="relative isolate overflow-hidden rounded-3xl p-6 sm:p-10">
        <div aria-hidden className="aurora absolute inset-0 -z-10 opacity-90" />
        <div aria-hidden className="absolute -bottom-24 -left-10 -z-10 size-80 rounded-full bg-[#ff5500]/15 blur-3xl" />
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-accent"><Compass className="size-3.5" />Discover</p>
        <h1 className="mt-2 max-w-3xl text-4xl font-black tracking-tight sm:text-6xl">Off the charts.</h1>
        <p className="mt-3 max-w-2xl text-sm text-muted sm:text-base">Scenes, remixes, DJ sets and artists on the rise — independent music from YouTube Music{src.audius ? ", Audius" : ""}{soundcloud.search ? " and SoundCloud" : ""}. Every list is real data from those services, never invented.</p>
      </header>

      <Section title="Scenes" subtitle="Pick a sound">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {SCENES.map((s, i) => <SceneTile key={s.slug} {...s} i={i} />)}
        </div>
      </Section>

      {src.audius ? (
        <>
          {home.isLoading && !home.data ? <Skeleton className="h-56" /> : under.length > 0 && (
            <Section title="Rising now" subtitle="Audius underground chart" action={<PlayAll tracks={under} context={ctx} className="!size-11" />}>
              <Shelf>{under.slice(0, 24).map((t, i) => <WorldTrackCard key={t.id} list={under} index={i} context={ctx} />)}</Shelf>
            </Section>
          )}
          {!!rising.data?.artists.length && (
            <Section title="Emerging artists" subtitle="Behind this week's underground chart">
              <Shelf>{rising.data.artists.map((a) => <WorldArtistCard key={a.id} artist={a} />)}</Shelf>
            </Section>
          )}
        </>
      ) : src.ready && (
        <div className="hairline flex flex-col gap-3 rounded-2xl bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-accent" />More independent artists with Audius</p>
            <p className="max-w-2xl text-sm text-muted">Audius is an open network of independent artists. Switch it on to add its underground chart, rising artists and full-length tracks to Discover.</p>
          </div>
          {src.canToggle && <Link href="/settings#sources" className="inline-flex h-10 shrink-0 items-center rounded-full bg-fg px-5 text-sm font-semibold text-bg">Music sources</Link>}
        </div>
      )}

      {ready && (soundcloud.search ? (
        <div className="hairline flex flex-col gap-3 rounded-2xl bg-gradient-to-br from-[#ff5500]/[0.14] via-card to-card p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="font-semibold">SoundCloud scenes</p>
            <p className="max-w-2xl text-sm text-muted">New uploads from SoundCloud&apos;s underground, ranked by plays — each scene page has a SoundCloud section.</p>
          </div>
          <Link href="/soundcloud" className="inline-flex h-10 shrink-0 items-center rounded-full bg-[#ff5500] px-5 text-sm font-semibold text-white">Open SoundCloud</Link>
        </div>
      ) : <SoundCloudSetup compact />)}
    </div>
  );
}
