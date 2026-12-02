"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// A world-catalog artist: an Audius user or a YouTube channel (popular and latest songs,
// albums and playlists). Shared by /world/artist/:id and /world/youtube/:channelId.

import type { WorldArtistDTO, WorldPlaylistDTO, WorldTrackDTO } from "@openfy/shared";
import { BadgeCheck, ExternalLink, Radio } from "lucide-react";
import { motion } from "framer-motion";
import { useState } from "react";
import { formatCount, PlayAll, useWorldFollow, WorldPlaylistCard, WorldTrackList } from "@/components/world";
import { Button, Cover, ErrorState, Section, Shelf, Skeleton, Tabs } from "@/components/ui";
import { usePlayer } from "@/lib/player";
import { useApi } from "@/lib/api";

interface Data { artist: WorldArtistDTO; popular: WorldTrackDTO[]; latest: WorldTrackDTO[]; albums: WorldPlaylistDTO[]; playlists: WorldPlaylistDTO[] }

export function WorldArtistView({ provider, id }: { provider: "audius" | "youtube"; id: string }) {
  const yt = provider === "youtube";
  const { data, error, mutate } = useApi<Data>(yt ? `world/youtube/${encodeURIComponent(id)}` : `world/artist/${encodeURIComponent(id)}`);
  const [tab, setTab] = useState<"popular" | "latest">("popular");
  const [more, setMore] = useState(false);
  const follow = useWorldFollow(id, provider);
  const startRadio = usePlayer((s) => s.startRadio);
  if (error) return <div className="pt-6"><ErrorState error={error} retry={() => void mutate()} /></div>;
  if (!data) return <div className="space-y-6 pt-6"><Skeleton className="h-72" /><Skeleton className="h-96" /></div>;
  const a = data.artist;
  const list = tab === "popular" ? data.popular : data.latest;
  const ctx = { type: "world-artist", id: `${a.id}:${tab}`, label: a.name, href: yt ? `/world/youtube/${a.id}` : `/world/artist/${a.id}` };

  return (
    <div className="space-y-10">
      <header className="relative isolate -mx-4 -mt-16 flex min-h-80 items-end overflow-hidden px-4 pb-8 pt-24 sm:-mx-6 sm:px-6">
        <Cover src={a.coverUrl ?? a.avatarUrl} alt="" className="absolute inset-0 -z-10 size-full opacity-60" rounded="" priority />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-surface via-surface/50 to-transparent" />
        <div className="flex items-end gap-5">
          <Cover src={a.avatarUrl} alt={a.name} className="hidden size-36 shrink-0 shadow-2xl shadow-black/60 sm:block" rounded="rounded-full" priority />
          <div className="min-w-0 space-y-3">
            {a.verified && <p className="flex items-center gap-1.5 text-sm font-medium"><BadgeCheck className="size-5 fill-accent text-surface" />Verified on Audius</p>}
            <h1 className="break-words text-4xl font-black tracking-tight sm:text-6xl">{a.name}</h1>
            <p className="text-sm text-white/80">{yt ? <>Artist on YouTube Music{a.followers ? ` · ${formatCount(a.followers)} subscribers` : ""}</> : <>@{a.handle} · {formatCount(a.followers)} followers · {a.trackCount} tracks</>}</p>
          </div>
        </div>
      </header>
      <div className="flex flex-wrap items-center gap-3">
        <PlayAll tracks={list} context={ctx} />
        <motion.div whileTap={{ scale: 0.94 }}>
          <Button variant={follow.following ? "outline" : "primary"} onClick={follow.toggle}>{follow.following ? "Following" : "Follow"}</Button>
        </motion.div>
        <Button variant="ghost" icon={<Radio className="size-4" />} onClick={() => void startRadio({ type: yt ? "world-ytartist" : "world-artist", id: a.id, label: `${a.name} Radio` })}>Artist radio</Button>
        <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-muted ring-1 ring-white/15 transition hover:text-fg hover:ring-white/30">
          Open on {yt ? "YouTube Music" : "Audius"} <ExternalLink className="size-3.5" />
        </a>
      </div>
      <div className="@container"><div className="grid grid-cols-1 gap-10 @4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Section title="Tracks" action={<Tabs tabs={[{ id: "popular", label: "Popular" }, { id: "latest", label: "Latest" }]} value={tab} onChange={(v) => { setTab(v); setMore(false); }} />}>
          {list.length ? (
            <>
              <WorldTrackList tracks={more ? list : list.slice(0, 10)} numbered context={ctx} />
              {list.length > 10 && <button onClick={() => setMore(!more)} className="px-3 text-sm font-semibold text-muted hover:text-fg">{more ? "Show less" : "See more"}</button>}
            </>
          ) : <p className="text-sm text-muted">This artist has no streamable tracks.</p>}
        </Section>
        <Section title="About">
          <div className="hairline whitespace-pre-line rounded-2xl bg-card p-5 text-sm leading-relaxed text-fg/90">{a.bio || "This artist hasn't written a bio yet."}</div>
        </Section>
      </div></div>
      {data.albums.length > 0 && <Section title="Albums"><Shelf>{data.albums.map((p) => <WorldPlaylistCard key={p.id} playlist={p} />)}</Shelf></Section>}
      {data.playlists.length > 0 && <Section title="Playlists"><Shelf>{data.playlists.map((p) => <WorldPlaylistCard key={p.id} playlist={p} />)}</Shelf></Section>}
    </div>
  );
}
