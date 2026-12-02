"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// One genre: YouTube Music's popular recent songs for it and, when the listener has Audius on,
// the Audius chart for it by week, month or all time ("all" = the overall Audius chart).

import { genreFromSlug, youtubeGenreFromSlug, type WorldTrackDTO } from "@openfy/shared";
import { ChevronLeft, Radio } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { PlayAll, WorldTrackList } from "@/components/world";
import { Button, Empty, ErrorState, PageHeader, Section, Skeleton, Tabs } from "@/components/ui";
import { usePlayer } from "@/lib/player";
import { useApi } from "@/lib/api";
import { useSources } from "@/lib/sources";

type Time = "week" | "month" | "allTime";

const Rows = () => <div className="space-y-2">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>;

export default function WorldGenrePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [time, setTime] = useState<Time>("week");
  const startRadio = usePlayer((s) => s.startRadio);
  const src = useSources();
  const ytGenre = src.youtube ? youtubeGenreFromSlug(slug) : null;
  const auGenre = slug === "all" ? "all" : genreFromSlug(slug);
  const showAudius = src.audius && !!auGenre;
  const yt = useApi<{ tracks: WorldTrackDTO[]; limited: boolean }>(src.ready && ytGenre ? `world/genre/${encodeURIComponent(slug)}?source=youtube` : null);
  const au = useApi<{ tracks: WorldTrackDTO[] }>(src.ready && showAudius ? `world/genre/${encodeURIComponent(slug)}?time=${time}` : null);
  const name = ytGenre?.name ?? (slug === "all" ? "Top tracks" : genreFromSlug(slug) ?? "Genre");
  const ytCtx = { type: "world-genre", id: `yt:${slug}`, label: `${name} · YouTube Music`, href: `/world/genre/${slug}` };
  const auCtx = { type: "world-genre", id: `${slug}:${time}`, label: `${name} · Audius charts`, href: `/world/genre/${slug}` };
  const lead = ytGenre ? yt.data?.tracks : au.data?.tracks;

  const back = <Link href="/world" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ChevronLeft className="size-4" />World catalog</Link>;
  if (src.ready && !ytGenre && !showAudius) {
    return (
      <div className="space-y-6 pt-2">
        {back}
        <Empty title={auGenre ? `${name} comes from Audius` : "Genre not found"}>
          {auGenre && src.canToggle ? <>This chart comes from Audius, the network of independent artists. Switch it on in <Link href="/settings#sources" className="text-accent hover:underline">Settings → Music sources</Link> to see it.</> : "Pick another genre in the world catalog."}
        </Empty>
      </div>
    );
  }

  return (
    <div className="space-y-6 pt-2">
      {back}
      <PageHeader eyebrow={ytGenre ? (showAudius ? "YouTube Music · Audius" : "YouTube Music") : "Audius charts"} title={name} actions={!!lead?.length && (
        <div className="flex items-center gap-2">
          {slug !== "all" && <Button variant="ghost" icon={<Radio className="size-4" />} onClick={() => void startRadio(ytGenre ? { type: "world-ytgenre", id: slug, label: `${name} Radio` } : { type: "world-genre", id: slug, label: `${name} Radio` })}>Genre radio</Button>}
          <PlayAll tracks={lead} context={ytGenre ? ytCtx : auCtx} />
        </div>
      )}>
        {ytGenre ? `The most-viewed ${name} music of the last few months on YouTube Music.` : `The most played ${slug === "all" ? "" : `${name} `}tracks on the Audius network.`}
      </PageHeader>

      {ytGenre && (
        yt.error ? <ErrorState error={yt.error} retry={() => void yt.mutate()} />
          : !yt.data ? <Rows />
          : yt.data.tracks.length ? <WorldTrackList tracks={yt.data.tracks} numbered context={ytCtx} />
          : <p className="text-sm text-muted">{yt.data.limited
            ? "Genre pages are refreshed with YouTube searches, and this server has used today's. Try again tomorrow."
            : "No songs for this genre right now. Try again later."}</p>
      )}

      {showAudius && (
        <Section title={ytGenre ? "Independent artists" : "Charts"} subtitle={ytGenre ? "Audius charts" : undefined}>
          <div className="space-y-4">
            <Tabs tabs={[{ id: "week", label: "This week" }, { id: "month", label: "This month" }, { id: "allTime", label: "All time" }]} value={time} onChange={setTime} />
            {au.error ? <ErrorState error={au.error} retry={() => void au.mutate()} />
              : !au.data ? <Rows />
              : au.data.tracks.length ? <WorldTrackList tracks={au.data.tracks} numbered showGenre={slug === "all"} context={auCtx} />
              : <p className="text-sm text-muted">No streamable tracks in this chart right now.</p>}
          </div>
        </Section>
      )}
    </div>
  );
}
