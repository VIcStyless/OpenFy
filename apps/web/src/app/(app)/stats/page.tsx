"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import { GENRES, MOODS, compactNumber, formatMinutes, type TrackDTO, type WorldTrackDTO } from "@openfy/shared";
import { BarChart3, Gift } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Columns, ShareBars } from "@/components/charts";
import { ListeningTimeline } from "@/components/timeline";
import { Cover, Empty, PageHeader, Skeleton, Tabs } from "@/components/ui";
import { tzOffset, useApi } from "@/lib/api";
import { fromDTO, fromWorld, usePlayer } from "@/lib/player";
import { useMe } from "@/lib/session";

interface Stats {
  totalMs: number; plays: number; uniqueTracks: number; uniqueArtists: number; longestStreakDays: number; peakHour: number | null;
  busiestDay: { date: string; ms: number } | null; daily: { date: string; ms: number; plays: number }[]; hours: number[]; weekdays: number[];
  topTracks: { id: string; plays: number; ms: number; track: TrackDTO | null; world: WorldTrackDTO | null }[]; topArtists: { id: string; name: string; slug: string; href: string | null; imageUrl: string; plays: number; ms: number }[];
  topGenres: { slug: string; share: number; ms: number }[]; topMoods: { slug: string; share: number; ms: number }[];
}
type Range = "7" | "30" | "90" | "365" | "all";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="hairline rounded-2xl bg-card p-4"><p className="text-xs text-muted">{label}</p><p className="mt-1 text-2xl font-black tabular-nums sm:text-3xl">{value}</p>{sub && <p className="text-xs text-muted">{sub}</p>}</div>;
}

export default function StatsPage() {
  const { me, loading } = useMe();
  const [range, setRange] = useState<Range>("30");
  const { data } = useApi<{ stats: Stats }>(me ? `stats?days=${range}&tz=${tzOffset()}` : null);
  const playTracks = usePlayer((s) => s.playTracks);
  if (!loading && !me) return <div className="pt-6"><Empty icon={<BarChart3 className="size-5" />} title="Sign in to see your statistics" action={<Link href="/login?next=/stats" className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-semibold text-bg">Sign in</Link>} /></div>;
  const s = data?.stats;
  const daily = s ? (s.daily.length > 120 ? s.daily.slice(-120) : s.daily) : [];
  return (
    <div className="space-y-8 pt-2">
      <PageHeader eyebrow="Listening analytics" title="Statistics" actions={<Link href="/wrapped" className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-4 text-sm font-semibold text-accent-fg"><Gift className="size-4" />OpenFy Wrapped</Link>} />
      <Tabs<Range> value={range} onChange={setRange} tabs={[{ id: "7", label: "7 days" }, { id: "30", label: "30 days" }, { id: "90", label: "90 days" }, { id: "365", label: "Year" }, { id: "all", label: "All time" }]} />
      {!s ? <Skeleton className="h-96" /> : !s.plays ? <Empty title="No listening in this period">Play some music and your stats will appear here.</Empty> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Time listened" value={formatMinutes(s.totalMs)} sub={`${compactNumber(s.plays)} plays`} />
            <Tile label="Different tracks" value={String(s.uniqueTracks)} sub={`${s.uniqueArtists} artists`} />
            <Tile label="Longest streak" value={`${s.longestStreakDays} days`} sub="in a row" />
            <Tile label="Peak hour" value={s.peakHour != null ? `${String(s.peakHour).padStart(2, "0")}:00` : "—"} sub={s.busiestDay ? `Busiest day ${new Date(s.busiestDay.date).toLocaleDateString("en", { month: "short", day: "numeric" })}` : undefined} />
          </div>
          <ListeningTimeline />
          <div className="hairline rounded-3xl bg-card p-5">
            <h2 className="mb-4 text-sm font-semibold">Minutes per day</h2>
            <Columns caption="Minutes listened per day" height={170} data={daily.map((d) => ({ label: new Date(d.date + "T00:00:00Z").toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" }), value: Math.round(d.ms / 60000), display: `${Math.round(d.ms / 60000)} min · ${d.plays} plays` }))} xTicks={(_, i) => (i % Math.ceil(daily.length / 6) === 0 ? new Date(daily[i]!.date + "T00:00:00Z").toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" }) : null)} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="hairline rounded-3xl bg-card p-5">
              <h2 className="mb-4 text-sm font-semibold">Time of day</h2>
              <Columns caption="Minutes by hour of day" height={130} data={s.hours.map((ms, h) => ({ label: `${String(h).padStart(2, "0")}:00`, value: Math.round(ms / 60000), display: `${Math.round(ms / 60000)} min` }))} xTicks={(_, i) => (i % 6 === 0 ? `${i}h` : null)} />
            </div>
            <div className="hairline rounded-3xl bg-card p-5">
              <h2 className="mb-4 text-sm font-semibold">Day of week</h2>
              <Columns caption="Minutes by weekday" height={130} data={s.weekdays.map((ms, d) => ({ label: DAYS[d]!, value: Math.round(ms / 60000), display: `${Math.round(ms / 60000)} min` }))} xTicks={(d) => d.label} />
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="hairline rounded-3xl bg-card p-5 lg:col-span-1">
              <h2 className="mb-4 text-sm font-semibold">Top artists</h2>
              <ol className="space-y-2">{s.topArtists.slice(0, 8).map((a, i) => (
                <li key={a.id}><Link href={a.href ?? "/stats"} className="flex items-center gap-3 rounded-xl p-1 hover:bg-white/[0.04]"><span className="w-4 text-xs tabular-nums text-muted">{i + 1}</span><Cover src={a.imageUrl} alt="" className="size-9" rounded="rounded-full" /><span className="min-w-0 flex-1 truncate text-sm font-medium">{a.name}</span><span className="text-xs tabular-nums text-muted">{formatMinutes(a.ms)}</span></Link></li>
              ))}</ol>
            </div>
            <div className="hairline rounded-3xl bg-card p-5">
              <h2 className="mb-4 text-sm font-semibold">Top tracks</h2>
              <ol className="space-y-2">{s.topTracks.slice(0, 8).map((t, i) => (
                <li key={t.id}><button onClick={() => playTracks(s.topTracks.map((x) => (x.track ? fromDTO(x.track) : fromWorld(x.world!))), i, { type: "stats", label: "Your top tracks", href: "/stats" })} className="flex w-full items-center gap-3 rounded-xl p-1 text-left hover:bg-white/[0.04]"><span className="w-4 text-xs tabular-nums text-muted">{i + 1}</span><Cover src={t.track?.coverUrl ?? t.world!.artworkUrl} alt="" className="size-9" rounded="rounded-md" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{t.track?.title ?? t.world!.title}</span><span className="block truncate text-xs text-muted">{t.track?.artist.name ?? t.world!.artist}</span></span><span className="text-xs tabular-nums text-muted">{t.plays}×</span></button></li>
              ))}</ol>
            </div>
            <div className="hairline space-y-6 rounded-3xl bg-card p-5">
              <div><h2 className="mb-4 text-sm font-semibold">Genres</h2><ShareBars caption="Genre share" data={s.topGenres.slice(0, 5).map((g) => ({ label: GENRES.find((x) => x.slug === g.slug)?.name ?? g.slug.replace(/^world:/, ""), value: g.share, display: `${Math.round(g.share * 100)}%` }))} /></div>
              <div><h2 className="mb-4 text-sm font-semibold">Moods</h2><ShareBars caption="Mood share" data={s.topMoods.slice(0, 4).map((g) => ({ label: MOODS.find((x) => x.slug === g.slug)?.name ?? g.slug, value: g.share, display: `${Math.round(g.share * 100)}%` }))} /></div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
