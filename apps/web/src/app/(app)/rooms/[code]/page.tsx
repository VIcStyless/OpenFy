"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy Rooms — synchronized listening. The server owns the clock; each client corrects drift.
import { ROOM_REACTIONS, type RoomState, type TrackDTO, type WorldTrackDTO } from "@openfy/shared";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronUp, Copy, Crown, LogOut, Pause, Play, QrCode as QrCodeIcon, Search, Send, Share2, SkipForward, Trash2, UserX, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { Menu } from "@/components/music";
import { QrCode } from "@/components/qr";
import { Badge, Button, Cover, Dialog, Empty, IconButton, Skeleton, Switch, cn } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { fromDTO, fromWorld, usePlayer } from "@/lib/player";
import { TrackSearchResults } from "@/components/track-search";
import { useMe } from "@/lib/session";
import { useSources } from "@/lib/sources";
import { toast } from "@/lib/toast";

type State = RoomState & { serverTime: number };

/** Invite friends: the room's link as a QR code to scan, the code to type, copy and share. */
function InviteDialog({ open, onClose, code, name }: { open: boolean; onClose: () => void; code: string; name: string }) {
  const url = typeof window === "undefined" ? "" : `${location.origin}/rooms/${code}`;
  const share = async () => {
    try { await navigator.share({ title: `Listen with me on OpenFy: ${name}`, url }); } catch { /* cancelled */ }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Invite friends">
      <div className="flex flex-col items-center gap-4 text-center">
        {url && <div className="rounded-2xl bg-white p-3 shadow-xl"><QrCode value={url} size={208} label={`QR code linking to the room ${name}`} /></div>}
        <p className="text-sm text-muted">Scan to join, or enter the code at <span className="font-semibold text-fg">Rooms</span>:</p>
        <p className="font-mono text-3xl font-black tracking-[0.3em]">{code}</p>
        <div className="flex w-full gap-2">
          <Button variant="secondary" className="flex-1" icon={<Copy className="size-4" />} onClick={() => { void navigator.clipboard.writeText(url); toast.success("Invite link copied"); }}>Copy link</Button>
          {typeof navigator !== "undefined" && "share" in navigator && <Button variant="primary" className="flex-1" icon={<Share2 className="size-4" />} onClick={() => void share()}>Share</Button>}
        </div>
        <p className="text-xs text-muted">Friends need an OpenFy account on this server. Only the songs from sources that allow listening together are synced.</p>
      </div>
    </Dialog>
  );
}

export default function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const code = use(params).code.toUpperCase();
  const { me, loading } = useMe();
  const router = useRouter();
  const { data: roomInfo, error: roomError } = useApi<{ room: { name: string; hostId: string } }>(`rooms/${code}`);
  const [state, setState] = useState<State | null>(null);
  const [status, setStatus] = useState<"connecting" | "live" | "error">("connecting");
  const [errMsg, setErrMsg] = useState("");
  const [synced, setSynced] = useState(true);
  const [reactions, setReactions] = useState<{ id: string; emoji: string; username: string; x: number }[]>([]);
  const [inviting, setInviting] = useState(false);
  const socket = useRef<Socket | null>(null);
  const offset = useRef(0); // serverNow - clientNow
  const stateRef = useRef<State | null>(null);
  stateRef.current = state;

  // Connect
  useEffect(() => {
    if (!me || roomError) return;
    let s: Socket | null = null;
    let alive = true;
    const prevAutoplay = usePlayer.getState().autoplayRadio;
    usePlayer.setState({ autoplayRadio: false }); // the room decides what plays next
    api<{ token: string; url: string }>(`rooms/${code}/token`, { method: "POST" })
      .then(({ token, url }) => {
        if (!alive) return;
        s = io(url, { auth: { token }, transports: ["websocket", "polling"] });
        socket.current = s;
        s.on("connect", () => {
          setStatus("live");
          const t0 = Date.now();
          s!.emit("time:ping", null, (serverNow: number) => { const rtt = Date.now() - t0; offset.current = serverNow + rtt / 2 - Date.now(); });
        });
        s.on("connect_error", (e) => { setStatus("error"); setErrMsg(e.message === "unauthorized" ? "Your room pass expired — reload the page." : "Can't reach the realtime server. Is it running?"); });
        s.on("room:state", (st: State) => setState(st));
        s.on("room:error", ({ message, fatal }: { message: string; fatal?: boolean }) => {
          toast.error(message);
          if (fatal) { setStatus("error"); setErrMsg(message); }
        });
        s.on("room:reaction", (r: { id: string; emoji: string; username: string }) => {
          setReactions((list) => [...list.slice(-24), { ...r, x: 10 + Math.random() * 80 }]);
          setTimeout(() => setReactions((list) => list.filter((x) => x.id !== r.id)), 2600);
        });
      })
      .catch((e) => { setStatus("error"); setErrMsg(e instanceof Error ? e.message : "Couldn't join"); });
    return () => { alive = false; s?.disconnect(); socket.current = null; usePlayer.setState({ autoplayRadio: prevAutoplay }); };
  }, [me, code, roomError]);

  const emit = useCallback((event: string, payload: Record<string, unknown> = {}) => socket.current?.emit(event, payload), []);

  // Keep the local player in sync with the room clock.
  const sync = useCallback(async () => {
    const st = stateRef.current;
    if (!st || !synced) return;
    const p = usePlayer.getState();
    const cur = st.current;
    if (!cur) { if (p.status === "playing" && p.context?.type === "room") p.pause(); return; }
    const serverNow = Date.now() + offset.current;
    const expected = (cur.playing ? cur.positionMs + (serverNow - cur.startedAt) : cur.positionMs) / 1000;
    const local = p.queue[p.index];
    if (!local || local.id !== cur.trackId || p.context?.type !== "room") {
      // World-catalog songs are queued as "youtube:<id>" / "audius:<id>" (the player uses the same ids).
      const world = /^(audius|youtube):(.+)$/.exec(cur.trackId);
      const next = world
        ? fromWorld((await api<{ track: WorldTrackDTO }>(`world/track/${world[1]}/${encodeURIComponent(world[2]!)}`)).track)
        : fromDTO((await api<{ track: TrackDTO }>(`tracks/${cur.trackId}`)).track);
      p.playTracks([next], 0, { type: "room", id: st.code, label: `Room · ${st.name}`, href: `/rooms/${st.code}` });
      setTimeout(() => usePlayer.getState().seek(expected + 0.4), 400);
      if (!cur.playing) setTimeout(() => usePlayer.getState().pause(), 450);
      return;
    }
    if (cur.playing && p.status !== "playing" && p.status !== "loading") p.play();
    if (!cur.playing && p.status === "playing") p.pause();
    if (Math.abs(p.position - expected) > 1.5 && expected < cur.durationMs / 1000) p.seek(expected);
  }, [synced]);

  useEffect(() => { void sync(); }, [state, sync]);
  useEffect(() => { const t = setInterval(() => void sync(), 3000); return () => clearInterval(t); }, [sync]);

  if (!loading && !me) return <div className="pt-6"><Empty title="Sign in to join this room" action={<Link href={`/login?next=/rooms/${code}`} className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-semibold text-bg">Sign in</Link>} /></div>;
  if (roomError) return <div className="pt-6"><Empty title="Room not found" action={<Link href="/community#rooms" className="text-sm font-semibold text-accent">Browse rooms →</Link>}>It may have been closed by the host.</Empty></div>;
  if (status === "error") return <div className="pt-6"><Empty title="Couldn't connect to the room">{errMsg}</Empty></div>;
  if (!state) return <div className="space-y-4 pt-6"><Skeleton className="h-48" /><Skeleton className="h-64" /></div>;

  const isHost = me?.id === state.hostId;
  const canControl = isHost || state.everyoneControls;
  const cur = state.current;
  const close = async () => {
    if (!confirm("Close this room for everyone?")) return;
    try { await api(`rooms/${code}`, { method: "DELETE" }); router.push("/community#rooms"); } catch (e) { toast.error(e); }
  };

  return (
    <div className="space-y-6 pt-2">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-accent"><span className="size-2 animate-pulse rounded-full bg-danger" />Live room</p>
          <h1 className="text-3xl font-black sm:text-4xl">{state.name}</h1>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">{state.members.length} listening · code <button onClick={() => { void navigator.clipboard.writeText(`${location.origin}/rooms/${code}`); toast.success("Invite link copied"); }} className="inline-flex items-center gap-1 font-mono font-semibold text-fg hover:text-accent">{code}<Copy className="size-3" /></button>
            <button onClick={() => setInviting(true)} className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-0.5 text-xs font-semibold text-fg transition hover:bg-white/15"><QrCodeIcon className="size-3.5" />Invite</button></p>
          <InviteDialog open={inviting} onClose={() => setInviting(false)} code={code} name={state.name} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-muted">Sync my player <Switch label="Sync my player" checked={synced} onChange={setSynced} /></label>
          {isHost && <label className="flex items-center gap-2 text-sm text-muted">Everyone controls <Switch label="Everyone controls" checked={state.everyoneControls} onChange={(v) => emit("room:settings", { everyoneControls: v })} /></label>}
          {isHost ? <Button variant="danger" size="sm" icon={<Trash2 className="size-3.5" />} onClick={() => void close()}>Close room</Button> : <Button variant="ghost" size="sm" icon={<LogOut className="size-3.5" />} onClick={() => router.push("/community#rooms")}>Leave</Button>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <div className="hairline relative overflow-hidden rounded-3xl bg-card p-5">
            <div aria-hidden className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
              <AnimatePresence>
                {reactions.map((r) => (
                  <motion.span key={r.id} initial={{ opacity: 0, y: 0, scale: 0.6 }} animate={{ opacity: [0, 1, 1, 0], y: -180, scale: 1.2 }} exit={{ opacity: 0 }} transition={{ duration: 2.4, ease: "easeOut" }}
                    className="absolute bottom-4 text-3xl drop-shadow-lg" style={{ left: `${r.x}%` }} title={r.username}>{r.emoji}</motion.span>
                ))}
              </AnimatePresence>
            </div>
            {cur ? (
              <div className="flex flex-col items-center gap-5 sm:flex-row">
                <Cover src={cur.coverUrl} alt="" className="size-40 shrink-0 shadow-2xl" rounded="rounded-2xl" />
                <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
                  <Badge tone="accent">{cur.playing ? "Now playing" : "Paused"}</Badge>
                  <h2 className="truncate text-2xl font-black">{cur.title}</h2>
                  <p className="text-muted">{cur.artistName}</p>
                  {canControl && (
                    <div className="flex justify-center gap-2 pt-2 sm:justify-start">
                      <Button variant="primary" icon={cur.playing ? <Pause className="size-4" /> : <Play className="size-4" />} onClick={() => emit(cur.playing ? "playback:pause" : "playback:play")}>{cur.playing ? "Pause" : "Play"}</Button>
                      <Button variant="outline" icon={<SkipForward className="size-4" />} onClick={() => emit("playback:skip")}>Skip</Button>
                    </div>
                  )}
                  {!synced && <Button size="sm" variant="ghost" onClick={() => setSynced(true)}>Re-sync to room</Button>}
                </div>
              </div>
            ) : <Empty title="Silence…">Add a track below to get the room started.</Empty>}
            <div className="relative z-20 mt-4 flex flex-wrap justify-center gap-1 border-t border-line pt-3 sm:justify-start" role="group" aria-label="React">
              {ROOM_REACTIONS.map((e) => (
                <button key={e} onClick={() => emit("reaction:send", { emoji: e })} aria-label={`React ${e}`} className="grid size-9 place-items-center rounded-full text-lg transition hover:scale-125 hover:bg-white/[0.08] active:scale-95">{e}</button>
              ))}
            </div>
          </div>
          <RoomQueue state={state} me={me?.id ?? ""} canControl={canControl} emit={emit} />
        </div>
        <div className="space-y-6">
          <AddTrack emit={emit} />
          <Chat state={state} emit={emit} me={me?.id ?? ""} isHost={isHost} />
          <div className="hairline rounded-3xl bg-card p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><Users className="size-4" />Listeners</h3>
            <div className="flex flex-wrap gap-2">{state.members.map((m) => <span key={m.userId} className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] py-1 pl-3 pr-1 text-xs">{m.isHost && <Crown className="size-3 text-amber-300" />}{m.displayName}{isHost && m.userId !== me?.id ? (
              <Menu label={`Options for ${m.displayName}`} items={[
                { label: "Make host", icon: <Crown />, onClick: () => emit("room:host", { userId: m.userId }) },
                { label: "Remove from room", icon: <UserX />, danger: true, onClick: () => { if (confirm(`Remove ${m.displayName} from this room? They won't be able to rejoin while it's open.`)) emit("member:kick", { userId: m.userId }); } },
              ]} />
            ) : <span className="w-2" />}</span>)}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function RoomQueue({ state, me, canControl, emit }: { state: State; me: string; canControl: boolean; emit: (e: string, p?: Record<string, unknown>) => void }) {
  return (
    <div className="hairline rounded-3xl bg-card p-4">
      <h3 className="mb-3 text-sm font-semibold">Up next · vote to move tracks up</h3>
      {!state.queue.length && <p className="text-sm text-muted">The queue is empty.</p>}
      <div className="space-y-1">
        {state.queue.map((q) => {
          const voted = q.votes.includes(me);
          return (
            <div key={q.id} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-white/[0.04]">
              <button onClick={() => emit("queue:vote", { itemId: q.id })} aria-label={voted ? "Remove vote" : "Vote up"} className={cn("flex w-11 shrink-0 flex-col items-center rounded-lg py-1 text-xs font-bold", voted ? "bg-accent text-accent-fg" : "bg-white/[0.06] text-muted hover:text-fg")}>
                <ChevronUp className="size-4" />{q.votes.length}
              </button>
              <Cover src={q.coverUrl} alt="" className="size-10" rounded="rounded-md" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{q.title}</p><p className="truncate text-xs text-muted">{q.artistName}</p></div>
              {(canControl || q.addedBy === me) && <IconButton label="Remove from room queue" size="sm" onClick={() => emit("queue:remove", { itemId: q.id })}><Trash2 className="size-3.5" /></IconButton>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AddTrack({ emit }: { emit: (e: string, p?: Record<string, unknown>) => void }) {
  const [q, setQ] = useState("");
  const src = useSources();
  return (
    <div className="hairline space-y-3 rounded-3xl bg-card p-4">
      <h3 className="text-sm font-semibold">Add to the room</h3>
      <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={src.audius ? "Search songs on YouTube, OpenFy and Audius" : "Search songs on YouTube Music and OpenFy"} aria-label="Search songs to add to room" className="h-10 w-full rounded-xl bg-white/[0.06] pl-9 pr-3 text-sm outline-none ring-1 ring-line focus:ring-accent" /></div>
      <TrackSearchResults q={q} onPick={(t) => { emit("queue:add", { trackId: t.ref }); toast.success(`Queued “${t.title}”`); setQ(""); }} />
    </div>
  );
}

function Chat({ state, emit, me, isHost }: { state: State; emit: (e: string, p?: Record<string, unknown>) => void; me: string; isHost: boolean }) {
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement>(null);
  // Keep the newest message in view by scrolling the chat itself (not the whole page).
  useEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; }, [state.chat.length]);
  return (
    <div className="hairline flex h-80 flex-col rounded-3xl bg-card p-4">
      <h3 className="mb-2 text-sm font-semibold">Chat</h3>
      <div ref={box} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto text-sm" aria-live="polite">
        {!state.chat.length && <p className="text-muted">Say hi 👋</p>}
        {state.chat.map((m) => (
          <p key={m.id} className="group flex items-start gap-1 break-words">
            <span className="min-w-0 flex-1"><span className="font-semibold text-accent">{m.username}</span> {m.text}</span>
            {(m.userId === me || isHost) && <button onClick={() => emit("chat:delete", { messageId: m.id })} aria-label="Delete message" className="shrink-0 rounded p-0.5 text-muted opacity-0 transition hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"><X className="size-3.5" /></button>}
          </p>
        ))}
      </div>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { emit("chat:send", { text }); setText(""); } }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Message" aria-label="Chat message" className="h-10 flex-1 rounded-xl bg-white/[0.06] px-3 text-sm outline-none ring-1 ring-line focus:ring-accent" />
        <IconButton label="Send" type="submit"><Send className="size-4" /></IconButton>
      </form>
    </div>
  );
}
