"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Your listening, month by month: minutes, the month's top artist and song, and new artists.
import { Sparkles } from "lucide-react";
import Link from "next/link";
import { Cover, Skeleton } from "@/components/ui";
import { tzOffset, useApi } from "@/lib/api";

interface Month {
  month: string; minutes: number; plays: number;
  topArtist: { name: string; href: string | null; imageUrl: string } | null;
  topTrack: { title: string; artist: string; coverUrl: string } | null;
  newArtists: { name: string; href: string | null; imageUrl: string }[];
  newArtistCount: number;
}

const monthName = (m: string, opts: Intl.DateTimeFormatOptions = { month: "long", year: "numeric" }) =>
  new Date(`${m}-01T12:00:00Z`).toLocaleDateString("en", { ...opts, timeZone: "UTC" });

export function ListeningTimeline() {
  const { data } = useApi<{ months: Month[] }>(`stats/timeline?months=12&tz=${tzOffset()}`);
  if (!data) return <Skeleton className="h-64" />;
  const months = data.months;
  const max = Math.max(1, ...months.map((m) => m.minutes));
  const latestNew = months.find((m) => m.newArtists.length);
  if (!months.some((m) => m.plays)) return null;
  return (
    <div className="space-y-6">
      {latestNew && (
        <div className="hairline rounded-3xl bg-gradient-to-br from-accent/20 via-card to-card p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-accent" />Recently discovered · {monthName(latestNew.month, { month: "long" })}</h2>
          <p className="mt-1 text-xs text-muted">{latestNew.newArtistCount} artist{latestNew.newArtistCount === 1 ? "" : "s"} you played for the first time</p>
          <div className="mt-4 flex flex-wrap gap-3">
            {latestNew.newArtists.map((a) => {
              const body = <><Cover src={a.imageUrl || `/api/v1/art/artist/${encodeURIComponent(a.name)}`} alt="" className="size-9" rounded="rounded-full" /><span className="text-sm font-medium">{a.name}</span></>;
              return a.href ? <Link key={a.name} href={a.href} className="flex items-center gap-2 rounded-full bg-white/[0.06] py-1 pl-1 pr-3 transition hover:bg-white/[0.12]">{body}</Link> : <span key={a.name} className="flex items-center gap-2 rounded-full bg-white/[0.06] py-1 pl-1 pr-3">{body}</span>;
            })}
          </div>
        </div>
      )}
      <div className="hairline rounded-3xl bg-card p-5">
        <h2 className="text-sm font-semibold">Your timeline</h2>
        <p className="mb-4 text-xs text-muted">The last 12 months of your listening on OpenFy, YouTube Music and Audius</p>
        <ol className="space-y-2">
          {months.map((m) => (
            <li key={m.month} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1fr)]">
              <span className="text-xs font-semibold text-muted">{monthName(m.month, { month: "short", year: "numeric" })}</span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="h-2 rounded-full bg-gradient-to-r from-accent to-accent-2" style={{ width: `${Math.max(m.minutes ? 3 : 0, (m.minutes / max) * 100)}%` }} />
                  <span className="shrink-0 text-xs tabular-nums text-muted">{m.minutes ? `${m.minutes.toLocaleString("en")} min` : "—"}</span>
                </div>
              </div>
              <div className="col-span-2 flex min-w-0 items-center gap-2 text-xs text-muted sm:col-span-1">
                {m.topArtist && (<>
                  <Cover src={m.topArtist.imageUrl || `/api/v1/art/artist/${encodeURIComponent(m.topArtist.name)}`} alt="" className="size-6 shrink-0" rounded="rounded-full" />
                  <span className="min-w-0 truncate"><b className="font-semibold text-fg">{m.topArtist.name}</b>{m.topTrack ? ` · “${m.topTrack.title}”` : ""}{m.newArtistCount ? ` · ${m.newArtistCount} new` : ""}</span>
                </>)}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
