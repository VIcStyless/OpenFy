"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// One Discover scene from every source that has it: YouTube Music (popular uploads of the last
// four months), Audius (its chart or most-played results) and SoundCloud (new uploads by plays).
import { sceneBySlug, SCENES, type Scene, type SoundCloudTrackDTO, type WorldTrackDTO } from "@openfy/shared";
import { AlertCircle } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { use } from "react";
import { PoweredBySoundCloud, SoundCloudSetup, SoundCloudTrackList } from "@/components/soundcloud";
import { Empty, ErrorState, Section, Skeleton } from "@/components/ui";
import { PlayAll, WorldTrackList } from "@/components/world";
import { useApi } from "@/lib/api";
import { useProviders } from "@/lib/providers";
import { useMe } from "@/lib/session";
import { useSources } from "@/lib/sources";

interface SceneData { scene: Scene; youtube: { tracks: WorldTrackDTO[]; limited: boolean; failed?: boolean } | null; audius: WorldTrackDTO[] | null }

export default function ScenePage({ params }: { params: Promise<{ scene: string }> }) {
  const slug = use(params).scene;
  const scene = sceneBySlug(slug);
  if (!scene) notFound();
  const src = useSources();
  const { me } = useMe();
  const prov = useProviders();
  const { data, error } = useApi<SceneData>(src.ready ? `discover/${slug}?${src.param}` : null);
  const sc = useApi<{ name: string; tracks: SoundCloudTrackDTO[] }>(prov.soundcloud.search && me ? `soundcloud/scene/${slug}` : null);
  const yt = data?.youtube?.tracks ?? [];
  const au = data?.audius ?? [];
  const ytCtx = { type: "scene", id: `youtube:${slug}`, label: `${scene.name} · YouTube Music`, href: `/discover/${slug}` };
  const auCtx = { type: "scene", id: `audius:${slug}`, label: `${scene.name} · Audius`, href: `/discover/${slug}` };
  const others = SCENES.filter((s) => s.slug !== slug);
  return (
    <div className="space-y-10 pt-2">
      <header className="relative isolate overflow-hidden rounded-3xl p-6 sm:p-10" style={{ background: `radial-gradient(90% 120% at 100% 0%, hsl(${scene.hue} 85% 55% / .55), transparent 60%), linear-gradient(160deg, hsl(${(scene.hue + 30) % 360} 50% 18%), var(--ofy-bg))` }}>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-snow/80"><Link href="/discover" className="hover:underline">Discover</Link> · Scene</p>
        <h1 className="mt-2 text-4xl font-black tracking-tight text-snow sm:text-6xl">{scene.name}</h1>
        <p className="mt-2 max-w-xl text-sm text-snow/80 sm:text-base">{scene.blurb}</p>
      </header>

      {error && <ErrorState error={error} />}
      {!data && !error && <Skeleton className="h-72" />}

      {data?.youtube && (
        <Section title="Popular on YouTube Music" subtitle="Most viewed, last four months" action={yt.length ? <PlayAll tracks={yt} context={ytCtx} className="!size-11" /> : undefined}>
          {yt.length ? <WorldTrackList tracks={yt.slice(0, 30)} numbered context={ytCtx} />
            : data.youtube.limited ? <p className="flex items-start gap-2 rounded-xl bg-amber-400/10 p-3 text-sm text-amber-200"><AlertCircle className="mt-0.5 size-4 shrink-0" />Today&apos;s YouTube searches on this server are used up; this scene&apos;s YouTube list will load tomorrow (Pacific time).</p>
            : <Empty title="YouTube didn't return songs for this scene">{data.youtube.failed ? "YouTube couldn't be reached. Try again later." : "Try another scene."}</Empty>}
        </Section>
      )}

      {data && (src.audius ? (
        <Section title="Independent artists on Audius" subtitle={scene.audius.genre ? "This month's chart" : "Most played"} action={au.length ? <PlayAll tracks={au} context={auCtx} className="!size-11" /> : undefined}>
          {au.length ? <WorldTrackList tracks={au} numbered context={auCtx} showGenre /> : <Empty title="Nothing on Audius for this scene right now" />}
        </Section>
      ) : src.canToggle && (
        <p className="text-sm text-muted">Audius has more {scene.name.toLowerCase()} from independent artists — <Link href="/settings#sources" className="font-semibold text-fg underline">switch it on in Settings</Link>.</p>
      ))}

      {prov.ready && (prov.soundcloud.search ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-xs font-medium uppercase tracking-wider text-[#ff7a33]">SoundCloud</p><h2 className="text-xl font-bold tracking-tight sm:text-2xl">New {scene.name.toLowerCase()} uploads</h2><p className="text-sm text-muted">Last 30 days, by plays · plays in a SoundCloud-only queue</p></div>
            <PoweredBySoundCloud />
          </div>
          {!me ? <p className="text-sm text-muted"><Link href={`/login?next=/discover/${slug}`} className="font-semibold text-fg underline">Sign in</Link> to see SoundCloud uploads.</p>
            : sc.error ? <ErrorState error={sc.error} /> : !sc.data ? <Skeleton className="h-60" />
            : sc.data.tracks.length ? <SoundCloudTrackList tracks={sc.data.tracks} numbered context={{ type: "soundcloud-scene", id: slug, label: `${scene.name} on SoundCloud`, href: `/discover/${slug}` }} />
            : <Empty title="No recent SoundCloud uploads found" />}
        </section>
      ) : <SoundCloudSetup query={scene.soundcloud.q ?? scene.name} compact />)}

      <Section title="More scenes">
        <div className="flex flex-wrap gap-2">{others.map((s) => <Link key={s.slug} href={`/discover/${s.slug}`} className="h-10 rounded-full bg-white/[0.06] px-5 text-sm font-semibold leading-10 transition hover:bg-white/[0.12]">{s.name}</Link>)}</div>
      </Section>
    </div>
  );
}
