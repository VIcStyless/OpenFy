"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import { timeAgo, type PublicUserDTO, type TrackDTO } from "@openfy/shared";
import { Plus, Radio, Swords, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { EqBars, PlayFab } from "@/components/music";
import { Badge, Button, Cover, Dialog, Empty, Input, PageHeader, Section, Skeleton, Switch, Tabs, cn } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { usePlayer } from "@/lib/player";
import { useMe, useRequireAuth } from "@/lib/session";
import { toast } from "@/lib/toast";

type Who = { username: string; displayName: string; avatarUrl: string };
type FeedItem = { id: string; type: "like" | "play" | "playlist"; at: string; user: Who; track?: TrackDTO; playlist?: { id: string; title: string; coverUrl: string } };
type Tab = "feed" | "rooms" | "battles" | "people";

function Feed() {
  const { me } = useMe();
  const { data } = useApi<{ items: FeedItem[]; nowPlaying: { user: Who; track: TrackDTO; at: string }[] }>(me ? "feed" : null, { refreshInterval: 60_000 });
  const playDTOs = usePlayer((s) => s.playDTOs);
  if (!me) return <Empty icon={<Users className="size-5" />} title="See what your friends are into" action={<Link href="/login?next=/community" className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-semibold text-bg">Sign in</Link>} />;
  if (!data) return <Skeleton className="h-96" />;
  if (!data.items.length) return <Empty icon={<Users className="size-5" />} title="Your feed is quiet">Follow people from the People tab to see their activity.</Empty>;
  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="space-y-2">
        {data.items.map((it) => (
          <div key={it.id} className="flex items-center gap-3 rounded-2xl p-2 hover:bg-white/[0.04]">
            <Link href={`/u/${it.user.username}`}><Cover src={it.user.avatarUrl} alt="" className="size-10" rounded="rounded-full" /></Link>
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate"><Link href={`/u/${it.user.username}`} className="font-semibold hover:underline">{it.user.displayName}</Link> <span className="text-muted">{it.type === "like" ? "liked" : it.type === "play" ? "listened to" : "created the playlist"}</span></p>
              {it.track && <button onClick={() => playDTOs([it.track!], 0, { type: "feed", label: `From ${it.user.displayName}` })} className="truncate text-left font-medium hover:text-accent">{it.track.title} <span className="text-muted">· {it.track.artist.name}</span></button>}
              {it.playlist && <Link href={`/playlist/${it.playlist.id}`} className="font-medium hover:text-accent">{it.playlist.title}</Link>}
            </div>
            {(it.track || it.playlist) && <Cover src={it.track?.coverUrl ?? it.playlist!.coverUrl} alt="" className="size-11" rounded="rounded-lg" />}
            <span className="w-16 shrink-0 text-right text-xs text-muted">{timeAgo(it.at)}</span>
          </div>
        ))}
      </div>
      <aside className="hairline h-fit space-y-3 rounded-3xl bg-card p-5">
        <h3 className="text-sm font-semibold">Friend activity</h3>
        {data.nowPlaying.map((n) => (
          <div key={n.user.username} className="flex items-center gap-3">
            <Cover src={n.user.avatarUrl} alt="" className="size-9" rounded="rounded-full" />
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{n.user.displayName}</p><p className="truncate text-xs text-muted">{n.track.title} · {n.track.artist.name}</p></div>
            <span className="text-[10px] text-muted">{timeAgo(n.at)}</span>
          </div>
        ))}
      </aside>
    </div>
  );
}

function People() {
  const { data, mutate } = useApi<{ items: (PublicUserDTO & { followers: number; mutual: boolean })[] }>("users");
  const guard = useRequireAuth();
  const follow = guard(async (u: string) => { try { await api(`users/${u}/follow`, { method: "PUT" }); toast.success(`Following @${u}`); await mutate(); } catch (e) { toast.error(e); } }, "Sign in to follow people");
  if (!data) return <Skeleton className="h-64" />;
  if (!data.items.length) return <Empty title="No suggestions right now">You already follow everyone we'd suggest.</Empty>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {data.items.map((u) => (
        <div key={u.id} className="hairline flex flex-col items-center gap-2 rounded-2xl bg-card p-4 text-center">
          <Link href={`/u/${u.username}`}><Cover src={u.avatarUrl} alt="" className="size-20" rounded="rounded-full" /></Link>
          <Link href={`/u/${u.username}`} className="font-semibold hover:underline">{u.displayName}</Link>
          <p className="text-xs text-muted">@{u.username} · {u.followers} followers</p>
          {u.mutual && <Badge tone="accent">Followed by friends</Badge>}
          <Button size="sm" variant="outline" onClick={() => follow(u.username)}>Follow</Button>
        </div>
      ))}
    </div>
  );
}

function Rooms() {
  const { data } = useApi<{ items: { code: string; name: string; isPublic: boolean; host: { displayName: string; avatarUrl: string } }[] }>("rooms", { refreshInterval: 30_000 });
  const router = useRouter();
  const guard = useRequireAuth();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [isPublic, setPublic] = useState(true);
  const [code, setCode] = useState("");
  const create = async () => {
    try { const r = await api<{ room: { code: string } }>("rooms", { body: { name, isPublic } }); router.push(`/rooms/${r.room.code}`); } catch (e) { toast.error(e); }
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon={<Plus className="size-4" />} onClick={guard(() => setOpen(true), "Sign in to host a room")}>Start a room</Button>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) router.push(`/rooms/${code.trim().toUpperCase()}`); }}>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Room code" maxLength={6} aria-label="Room code" className="h-10 w-32 rounded-full bg-white/[0.06] px-4 text-sm uppercase outline-none ring-1 ring-line focus:ring-accent" />
          <Button type="submit" variant="outline">Join</Button>
        </form>
      </div>
      {!data ? <Skeleton className="h-40" /> : !data.items.length ? <Empty icon={<Radio className="size-5" />} title="No live rooms">Start one and invite friends with the code.</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.items.map((r) => (
            <Link key={r.code} href={`/rooms/${r.code}`} className="hairline group flex items-center gap-4 rounded-2xl bg-card p-4 transition hover:bg-elevated">
              <div className="grid size-12 place-items-center rounded-xl bg-accent/15 text-accent"><EqBars /></div>
              <div className="min-w-0 flex-1"><p className="truncate font-semibold">{r.name}</p><p className="truncate text-xs text-muted">Hosted by {r.host.displayName} · {r.code}</p></div>
              {!r.isPublic && <Badge>Private</Badge>}
            </Link>
          ))}
        </div>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title="Start a listening room">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <Input label="Room name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={60} placeholder="Friday night synths" />
          <div className="flex items-center justify-between text-sm"><span>List publicly on Community</span><Switch label="Public" checked={isPublic} onChange={setPublic} /></div>
          <Button type="submit" variant="primary" className="w-full" disabled={name.trim().length < 2}>Create room</Button>
        </form>
      </Dialog>
    </div>
  );
}

type Battle = { id: string; title: string; endsAt: string; active: boolean; createdBy: { displayName: string }; a: TrackDTO; b: TrackDTO; votesA: number; votesB: number; myVote: "A" | "B" | null };

function TrackPicker({ label, value, onChange }: { label: string; value: TrackDTO | null; onChange: (t: TrackDTO) => void }) {
  const [q, setQ] = useState("");
  const [d, setD] = useState("");
  useEffect(() => { const t = setTimeout(() => setD(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  const { data } = useApi<{ tracks: TrackDTO[] }>(d ? `search?type=tracks&q=${encodeURIComponent(d)}` : null);
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted">{label}</p>
      {value ? (
        <div className="flex items-center gap-3 rounded-xl bg-white/[0.06] p-2"><Cover src={value.coverUrl} alt="" className="size-10" rounded="rounded-md" /><span className="min-w-0 flex-1 truncate text-sm">{value.title} · {value.artist.name}</span><Button size="sm" variant="ghost" onClick={() => onChange(null as unknown as TrackDTO)}>Change</Button></div>
      ) : (
        <>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a track" aria-label={label} className="h-10 w-full rounded-xl bg-white/[0.06] px-3 text-sm outline-none ring-1 ring-line focus:ring-accent" />
          <div className="max-h-40 space-y-1 overflow-y-auto">{data?.tracks.slice(0, 6).map((t) => <button key={t.id} type="button" onClick={() => onChange(t)} className="flex w-full items-center gap-2 rounded-lg p-1.5 text-left text-sm hover:bg-white/[0.06]"><Cover src={t.coverUrl} alt="" className="size-8" rounded="rounded" />{t.title} <span className="text-muted">· {t.artist.name}</span></button>)}</div>
        </>
      )}
    </div>
  );
}

function Battles() {
  const { data, mutate } = useApi<{ items: Battle[] }>("battles");
  const guard = useRequireAuth();
  const playDTOs = usePlayer((s) => s.playDTOs);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [a, setA] = useState<TrackDTO | null>(null);
  const [b, setB] = useState<TrackDTO | null>(null);
  const vote = guard(async (id: string, choice: "A" | "B") => {
    try { await api(`battles/${id}/vote`, { body: { choice } }); await mutate(); } catch (e) { toast.error(e); }
  }, "Sign in to vote");
  const create = async () => {
    if (!a || !b) return;
    try { await api("battles", { body: { title, trackAId: a.id, trackBId: b.id } }); setOpen(false); setTitle(""); setA(null); setB(null); await mutate(); toast.success("Battle started!"); } catch (e) { toast.error(e); }
  };
  return (
    <div className="space-y-6">
      <Button variant="primary" icon={<Swords className="size-4" />} onClick={guard(() => setOpen(true), "Sign in to start a battle")}>Start a battle</Button>
      {!data ? <Skeleton className="h-64" /> : !data.items.length ? <Empty icon={<Swords className="size-5" />} title="No battles yet">Pit two tracks against each other and let the community decide.</Empty> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.items.map((bt) => {
            const total = bt.votesA + bt.votesB || 1;
            const side = (t: TrackDTO, c: "A" | "B", votes: number) => (
              <div className={cn("relative flex flex-1 flex-col items-center gap-2 rounded-2xl p-3 text-center transition", bt.myVote === c ? "bg-accent/15 ring-1 ring-accent" : "bg-white/[0.03]")}>
                <div className="relative"><Cover src={t.coverUrl} alt="" className="size-24" rounded="rounded-xl" /><PlayFab className="absolute -bottom-2 -right-2 size-9 [&>svg]:size-4" onClick={() => playDTOs([t], 0, { type: "battle", label: bt.title })} /></div>
                <p className="line-clamp-1 text-sm font-semibold">{t.title}</p>
                <p className="line-clamp-1 text-xs text-muted">{t.artist.name}</p>
                <p className="text-2xl font-black tabular-nums">{Math.round((votes / total) * 100)}%</p>
                <Button size="sm" variant={bt.myVote === c ? "primary" : "outline"} disabled={!bt.active} onClick={() => vote(bt.id, c)}>{bt.myVote === c ? "Your pick" : "Vote"}</Button>
              </div>
            );
            return (
              <div key={bt.id} className="hairline space-y-3 rounded-3xl bg-card p-4">
                <div className="flex items-center justify-between gap-2"><h3 className="font-bold">{bt.title}</h3><Badge tone={bt.active ? "accent" : "default"}>{bt.active ? `Ends ${new Date(bt.endsAt).toLocaleDateString("en", { month: "short", day: "numeric" })}` : "Ended"}</Badge></div>
                <div className="flex items-stretch gap-2">{side(bt.a, "A", bt.votesA)}<span className="self-center text-xs font-black text-muted">VS</span>{side(bt.b, "B", bt.votesB)}</div>
                <div className="flex h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden><div className="bg-accent" style={{ width: `${(bt.votesA / total) * 100}%` }} /><div className="flex-1 bg-accent-2/70" /></div>
                <p className="text-xs text-muted">{bt.votesA + bt.votesB} votes · started by {bt.createdBy.displayName}</p>
              </div>
            );
          })}
        </div>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title="Start a battle">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <Input label="Question" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Best song for a rainy day" required minLength={3} maxLength={80} />
          <TrackPicker label="Track A" value={a} onChange={setA} />
          <TrackPicker label="Track B" value={b} onChange={setB} />
          <Button type="submit" variant="primary" className="w-full" disabled={!a || !b || title.trim().length < 3 || a?.id === b?.id}>Start battle (72 h)</Button>
        </form>
      </Dialog>
    </div>
  );
}

export default function CommunityPage() {
  const [tab, setTab] = useState<Tab>("feed");
  useEffect(() => { const h = location.hash.slice(1) as Tab; if (["feed", "rooms", "battles", "people"].includes(h)) setTab(h); }, []);
  const change = (t: Tab) => { setTab(t); history.replaceState(null, "", `#${t}`); };
  return (
    <div className="space-y-6 pt-2">
      <PageHeader eyebrow="OpenFy Social" title="Community">Follow people, listen together in real time, and settle debates with battles.</PageHeader>
      <Tabs<Tab> value={tab} onChange={change} tabs={[{ id: "feed", label: "Feed" }, { id: "rooms", label: "Rooms" }, { id: "battles", label: "Battles" }, { id: "people", label: "People" }]} />
      <Section title={tab === "feed" ? "Friends' activity" : tab === "rooms" ? "Live listening rooms" : tab === "battles" ? "Track battles" : "People you may like"}>
        {tab === "feed" ? <Feed /> : tab === "rooms" ? <Rooms /> : tab === "battles" ? <Battles /> : <People />}
      </Section>
    </div>
  );
}
