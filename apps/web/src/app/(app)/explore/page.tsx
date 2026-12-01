"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import type { ArtistDTO, TrackDTO } from "@openfy/shared";
import { compactNumber, genreSlug, hashString, WORLD_GENRES } from "@openfy/shared";
import { Flame, Sparkles, TrendingUp } from "lucide-react";
import Link from "next/link";
import { ArtistCard, MediaCard, TrackList } from "@/components/music";
import { Footer } from "@/components/shell";
import { Cover, PageHeader, Section, Shelf, Skeleton } from "@/components/ui";
import { useApi } from "@/lib/api";
import { usePlayer } from "@/lib/player";

interface Explore { genres: { slug: string; name: string; hue: number; trackCount: number }[]; moods: { slug: string; name: string; hue: number; trackCount: number }[]; trending: TrackDTO[]; fresh: TrackDTO[]; chart: TrackDTO[]; artists: ArtistDTO[] }

export default function ExplorePage() {
  const { data } = useApi<Explore>("explore");
  const playDTOs = usePlayer((s) => s.playDTOs);
  return (
    <div className="space-y-10 pt-2">
      <PageHeader eyebrow="Discovery" title="Explore">Genres, charts and the freshest music — from the world catalog and from artists uploading to OpenFy.</PageHeader>

      <Section title="Browse all genres" subtitle="World catalog">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {WORLD_GENRES.map((g, i) => {
            const hue = hashString(g) % 360;
            return (
              <Link
                key={g}
                href={`/world/genre/${genreSlug(g)}`}
                style={{ background: `linear-gradient(135deg, hsl(${hue} 70% 45%), hsl(${(hue + 60) % 360} 70% 18%))`, animationDelay: `${Math.min(i, 20) * 20}ms` }}
                className="group relative h-24 animate-rise overflow-hidden rounded-2xl p-4 text-snow shadow-lg shadow-black/20 transition duration-300 hover:-translate-y-1 hover:shadow-2xl"
              >
                <span className="relative z-10 text-lg font-black drop-shadow">{g}</span>
                <span aria-hidden className="absolute -bottom-6 -right-6 size-20 rounded-2xl bg-white/15 transition duration-500 group-hover:rotate-12 group-hover:scale-125" style={{ transform: "rotate(25deg)" }} />
              </Link>
            );
          })}
        </div>
      </Section>

      {(!data || data.genres.some((g) => g.trackCount > 0)) && <Section title="On OpenFy">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {!data && Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-32" />)}
          {data?.genres.map((g) => (
            <Link key={g.slug} href={`/explore/genre/${g.slug}`} className="group relative h-32 overflow-hidden rounded-2xl p-4 text-snow transition hover:scale-[1.02]" style={{ background: `linear-gradient(135deg, hsl(${g.hue} 70% 42%), hsl(${(g.hue + 50) % 360} 70% 18%))` }}>
              <span className="text-xl font-black">{g.name}</span>
              <span className="absolute bottom-3 left-4 text-xs text-snow/70">{g.trackCount} tracks</span>
              <Cover src={`/api/v1/art/genre/${g.slug}?hue=${g.hue}`} alt="" className="absolute -bottom-4 -right-4 size-24 rotate-[18deg] shadow-2xl transition group-hover:rotate-[8deg]" rounded="rounded-xl" />
            </Link>
          ))}
        </div>
      </Section>}

      {data && data.moods.some((m) => m.trackCount > 0) && <Section title="Moods">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {data?.moods.map((m) => (
            <Link key={m.slug} href={`/explore/mood/${m.slug}`} className="hairline group flex items-center gap-3 rounded-2xl bg-card p-3 transition hover:bg-elevated">
              <Cover src={`/api/v1/art/mood/${m.slug}?hue=${m.hue}`} alt="" className="size-12 shrink-0" rounded="rounded-xl" />
              <span><span className="block font-semibold">{m.name}</span><span className="text-xs text-muted">{m.trackCount} tracks</span></span>
            </Link>
          ))}
        </div>
      </Section>}

      {(!data || data.chart.length > 0) && <div className="grid gap-10 xl:grid-cols-2">
        <Section title="Trending" subtitle="Most played · last 7 days" action={<TrendingUp className="size-5 text-accent" />}>
          {data ? <TrackList tracks={data.trending.slice(0, 8)} context={{ type: "trending", label: "Trending", href: "/explore" }} showAlbum={false} compact /> : <Skeleton className="h-80" />}
        </Section>
        <Section title="OpenFy Top 20" subtitle="All-time plays" action={<Flame className="size-5 text-accent" />}>
          {data ? <TrackList tracks={data.chart.slice(0, 8)} context={{ type: "chart", label: "OpenFy Top 20", href: "/explore" }} showAlbum={false} compact /> : <Skeleton className="h-80" />}
        </Section>
      </div>}

      {!!data?.fresh.length && <Section title="Fresh finds" subtitle="Newest releases" action={<Sparkles className="size-5 text-accent" />}>
        <Shelf>
          {data?.fresh.map((t, i) => (
            <MediaCard key={t.id} href={t.album ? `/album/${t.album.slug}` : `/artist/${t.artist.slug}`} cover={t.coverUrl} title={t.title} subtitle={`${t.artist.name} · ${new Date(t.releaseDate).toLocaleDateString("en", { month: "short", year: "numeric" })}`} onPlay={() => playDTOs(data.fresh, i, { type: "fresh", label: "Fresh finds", href: "/explore" })} />
          ))}
        </Shelf>
      </Section>}

      {!!data?.artists.length && <Section title="Artists on OpenFy">
        <Shelf>{data.artists.map((a) => <div key={a.id} className="shrink-0"><ArtistCard artist={a} /><p className="-mt-1 text-center text-[11px] text-muted">{compactNumber(a.monthlyListeners)} monthly plays</p></div>)}</Shelf>
      </Section>}
      <Footer />
    </div>
  );
}
