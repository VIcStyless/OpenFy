"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import { type PlaylistDTO, type PublicUserDTO, type TrackDTO } from "@openfy/shared";
import { Flag, Lock, Settings } from "lucide-react";
import Link from "next/link";
import { use } from "react";
import { Menu, PlaylistCard, TrackList } from "@/components/music";
import { Badge, Button, Cover, Empty, ErrorState, Section, Shelf, Skeleton } from "@/components/ui";
import { playPlaylist } from "@/lib/actions";
import { api, useApi } from "@/lib/api";
import { useRequireAuth } from "@/lib/session";
import { useDialogs } from "@/lib/stores";
import { toast } from "@/lib/toast";

interface Profile { user: PublicUserDTO & { followers: number; following: number; isFollowing?: boolean; followsYou?: boolean }; isSelf?: boolean; private?: boolean; playlists: PlaylistDTO[]; topArtists: { id: string; name: string; slug: string; imageUrl: string; plays: number }[]; recent: TrackDTO[] }

export default function ProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = use(params);
  const { data, error, mutate } = useApi<Profile>(`users/${username}`);
  const guard = useRequireAuth();
  const open = useDialogs((d) => d.open);
  if (error) return <div className="pt-6"><ErrorState error={error} /></div>;
  if (!data) return <div className="space-y-6 pt-6"><Skeleton className="h-56" /><Skeleton className="h-64" /></div>;
  const u = data.user;
  const follow = guard(async () => { try { await api(`users/${u.username}/follow`, { method: u.isFollowing ? "DELETE" : "PUT" }); await mutate(); } catch (e) { toast.error(e); } }, "Sign in to follow people");
  return (
    <div className="space-y-10">
      <header className="relative isolate -mx-4 -mt-16 flex flex-col items-center gap-6 px-4 pb-6 pt-24 sm:-mx-6 sm:flex-row sm:items-end sm:px-6">
        <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden opacity-50"><Cover src={u.avatarUrl} alt="" className="size-full scale-150 blur-3xl" rounded="" /></div>
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-transparent to-surface" />
        <Cover src={u.avatarUrl} alt={u.displayName} className="size-44 shrink-0 shadow-2xl" rounded="rounded-full" priority />
        <div className="space-y-2 text-center sm:text-left">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/70">Profile</p>
          <h1 className="text-4xl font-black sm:text-6xl">{u.displayName}</h1>
          <p className="flex flex-wrap items-center justify-center gap-2 text-sm text-white/80 sm:justify-start">
            <span>@{u.username}</span>·<span><b className="text-fg">{u.followers}</b> followers</span>·<span><b className="text-fg">{u.following}</b> following</span>
            {u.plan !== "FREE" && <Badge tone="accent">Supporter</Badge>}
            {u.role === "ARTIST" && <Badge>Artist</Badge>}
            {u.followsYou && <Badge>Follows you</Badge>}
          </p>
          {u.bio && <p className="max-w-xl text-sm text-muted">{u.bio}</p>}
        </div>
      </header>
      <div className="flex gap-2">
        {data.isSelf ? <Link href="/settings" className="inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium ring-1 ring-line hover:bg-white/5"><Settings className="size-4" />Edit profile</Link> : <Button variant={u.isFollowing ? "outline" : "primary"} onClick={follow}>{u.isFollowing ? "Following" : "Follow"}</Button>}
        {!data.isSelf && <Menu items={[{ label: "Report user", icon: <Flag />, onClick: guard(() => open({ report: { targetType: "user", targetId: u.id, label: `@${u.username}` } })) }]} />}
      </div>
      {data.private ? <Empty icon={<Lock className="size-5" />} title="This profile is private" /> : (
        <>
          {!!data.topArtists.length && (
            <Section title="Top artists this month">
              <Shelf>{data.topArtists.map((a) => <Link key={a.id} href={`/artist/${a.slug}`} className="w-36 shrink-0 text-center"><Cover src={a.imageUrl} alt="" className="aspect-square w-full" rounded="rounded-full" /><p className="mt-2 truncate text-sm font-semibold">{a.name}</p><p className="text-xs text-muted">{a.plays} plays</p></Link>)}</Shelf>
            </Section>
          )}
          {!!data.recent.length && <Section title="Recently played"><TrackList tracks={data.recent} context={{ type: "profile", label: `${u.displayName}'s recent plays`, href: `/u/${u.username}` }} showAlbum={false} compact /></Section>}
          <Section title="Public playlists">
            {data.playlists.length ? <Shelf>{data.playlists.map((p) => <PlaylistCard key={p.id} playlist={p} onPlay={() => void playPlaylist(p.id, p.title)} />)}</Shelf> : <p className="text-sm text-muted">No public playlists yet.</p>}
          </Section>
        </>
      )}
    </div>
  );
}
