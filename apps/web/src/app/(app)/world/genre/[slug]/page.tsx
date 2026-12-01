"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Audius chart for one genre (or "all"), by week, month or all time.

import { genreFromSlug, type WorldTrackDTO } from "@openfy/shared";
import { ChevronLeft, Radio } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { PlayAll, WorldTrackList } from "@/components/world";
import { Button, ErrorState, PageHeader, Skeleton, Tabs } from "@/components/ui";
import { usePlayer } from "@/lib/player";
import { useApi } from "@/lib/api";

type Time = "week" | "month" | "allTime";

export default function WorldGenrePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [time, setTime] = useState<Time>("week");
  const startRadio = usePlayer((s) => s.startRadio);
  const { data, error, mutate } = useApi<{ genre: string | null; tracks: WorldTrackDTO[] }>(`world/genre/${encodeURIComponent(slug)}?time=${time}`);
  const name = slug === "all" ? "Top tracks" : genreFromSlug(slug) ?? "Genre";
  const ctx = { type: "world-genre", id: `${slug}:${time}`, label: `${name} · Audius charts`, href: `/world/genre/${slug}` };
  return (
    <div className="space-y-6 pt-2">
      <Link href="/world" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ChevronLeft className="size-4" />World catalog</Link>
      <PageHeader eyebrow="Audius charts" title={name} actions={data && (
        <div className="flex items-center gap-2">
          {slug !== "all" && <Button variant="ghost" icon={<Radio className="size-4" />} onClick={() => void startRadio({ type: "world-genre", id: slug, label: `${name} Radio` })}>Genre radio</Button>}
          <PlayAll tracks={data.tracks} context={ctx} />
        </div>
      )}>
        The most played {slug === "all" ? "" : `${name} `}tracks on the Audius network.
      </PageHeader>
      <Tabs tabs={[{ id: "week", label: "This week" }, { id: "month", label: "This month" }, { id: "allTime", label: "All time" }]} value={time} onChange={setTime} />
      {error ? <ErrorState error={error} retry={() => void mutate()} />
        : !data ? <div className="space-y-2">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>
        : data.tracks.length ? <WorldTrackList tracks={data.tracks} numbered showGenre={slug === "all"} context={ctx} />
        : <p className="text-sm text-muted">No streamable tracks in this chart right now.</p>}
    </div>
  );
}
