"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import { compactNumber, type AlbumDTO, type ArtistDTO, type TrackDTO } from "@openfy/shared";
import { BadgeCheck, Flag, MapPin, Radio } from "lucide-react";
import { use, useState } from "react";
import { AlbumCard, ArtistCard, Menu, PlayFab, TrackList } from "@/components/music";
import { Button, Cover, ErrorState, Section, Shelf, Skeleton } from "@/components/ui";
import { playAlbum } from "@/lib/actions";
import { api, useApi } from "@/lib/api";
import { usePlayer } from "@/lib/player";
import { useRequireAuth } from "@/lib/session";
import { useDialogs } from "@/lib/stores";
import { toast } from "@/lib/toast";

export default function ArtistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error, mutate } = useApi<{ artist: ArtistDTO; topTracks: TrackDTO[]; albums: AlbumDTO[]; similar: ArtistDTO[] }>(`artists/${id}`);
  const s = usePlayer();
  const guard = useRequireAuth();
  const open = useDialogs((d) => d.open);
  const [showAll, setShowAll] = useState(false);
  if (error) return <div className="pt-6"><ErrorState error={error} /></div>;
  if (!data) return <div className="space-y-6 pt-6"><Skeleton className="h-72" /><Skeleton className="h-96" /></div>;
  const { artist: a, topTracks } = data;
  const ctx = { type: "artist", id: a.id, label: a.name, href: `/artist/${a.slug}` };
  const follow = guard(async () => {
    try { await api(`artists/${a.id}/follow`, { method: a.following ? "DELETE" : "PUT" }); await mutate(); } catch (e) { toast.error(e); }
  }, "Sign in to follow artists");

  return (
    <div className="space-y-10">
      <header className="relative isolate -mx-4 -mt-16 flex min-h-80 items-end overflow-hidden px-4 pb-8 pt-24 sm:-mx-6 sm:px-6">
        <Cover src={a.imageUrl} alt="" className="absolute inset-0 -z-10 size-full opacity-70" rounded="" priority />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-surface via-surface/40 to-transparent" />
        <div className="space-y-3">
          {a.verified && <p className="flex items-center gap-1.5 text-sm font-medium"><BadgeCheck className="size-5 fill-accent text-surface" />Verified artist</p>}
          <h1 className="text-5xl font-black tracking-tight sm:text-7xl">{a.name}</h1>
          <p className="text-sm text-white/80">{compactNumber(a.monthlyListeners)} monthly plays · {compactNumber(a.followers)} followers</p>
        </div>
      </header>
      <div className="flex flex-wrap items-center gap-3">
        <PlayFab size="lg" playing={s.context?.id === a.id && s.status === "playing"} onClick={() => (s.context?.id === a.id ? s.toggle() : s.playDTOs(topTracks, 0, ctx))} />
        <Button variant="outline" onClick={follow}>{a.following ? "Following" : "Follow"}</Button>
        <Button variant="ghost" icon={<Radio className="size-4" />} onClick={() => void s.startRadio({ type: "artist", id: a.id, label: `${a.name} Radio` })}>Artist radio</Button>
        <Menu items={[{ label: "Report artist", icon: <Flag />, onClick: guard(() => open({ report: { targetType: "artist", targetId: a.id, label: a.name } })) }]} />
      </div>
      <div className="grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Section title="Popular">
          <TrackList tracks={showAll ? topTracks : topTracks.slice(0, 5)} context={ctx} showAlbum={false} compact extraMeta={(t) => <span className="text-muted/70">· {compactNumber(t.playCount)} plays</span>} />
          {topTracks.length > 5 && <button onClick={() => setShowAll(!showAll)} className="px-3 text-sm font-semibold text-muted hover:text-fg">{showAll ? "Show less" : "See more"}</button>}
        </Section>
        <Section title="About">
          <div className="hairline space-y-3 rounded-2xl bg-card p-5">
            <p className="text-sm leading-relaxed text-fg/90">{a.bio || "This artist hasn't written a bio yet."}</p>
            {a.country && <p className="flex items-center gap-1.5 text-xs text-muted"><MapPin className="size-3.5" />{a.country}</p>}
            {!!a.genres.length && <p className="text-xs text-muted">Genres: {a.genres.join(", ")}</p>}
          </div>
        </Section>
      </div>
      <Section title="Discography"><Shelf>{data.albums.map((x) => <AlbumCard key={x.id} album={x} onPlay={() => void playAlbum(x.id, x.title, x.slug)} />)}</Shelf></Section>
      {!!data.similar.length && <Section title="Fans also like"><Shelf>{data.similar.map((x) => <ArtistCard key={x.id} artist={x} />)}</Shelf></Section>}
    </div>
  );
}
