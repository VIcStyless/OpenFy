"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy Rooms — synchronized listening. The server owns the clock; each client corrects drift.
import type { RoomState, TrackDTO } from "@openfy/shared";
import { ChevronUp, Copy, Crown, LogOut, Pause, Play, Search, Send, SkipForward, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { Badge, Button, Cover, Empty, IconButton, Skeleton, Switch, cn } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { fromDTO, usePlayer } from "@/lib/player";
import { useMe } from "@/lib/session";
import { toast } from "@/lib/toast";

type State = RoomState & { serverTime: number };

export default function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const code = use(params).code.toUpperCase();
  const { me, loading } = useMe();
  const router = useRouter();
  const { data: roomInfo, error: roomError } = useApi<{ room: { name: string; hostId: string } }>(`rooms/${code}`);
  const [state, setState] = useState<State | null>(null);
  const [status, setStatus] = useState<"connecting" | "live" | "error">("connecting");
  const [errMsg, setErrMsg] = useState("");
  const [synced, setSynced] = useState(true);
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
        s.on("room:error", ({ message }: { message: string }) => toast.error(message));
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
      const { track } = await api<{ track: TrackDTO }>(`tracks/${cur.trackId}`);
      p.playTracks([fromDTO(track)], 0, { type: "room", id: st.code, label: `Room · ${st.name}`, href: `/rooms/${st.code}` });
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
          <p className="text-sm text-muted">{state.members.length} listening · code <button onClick={() => { void navigator.clipboard.writeText(`${location.origin}/rooms/${code}`); toast.success("Invite link copied"); }} className="inline-flex items-center gap-1 font-mono font-semibold text-fg hover:text-accent">{code}<Copy className="size-3" /></button></p>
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
          </div>
          <RoomQueue state={state} me={me?.id ?? ""} canControl={canControl} emit={emit} />
        </div>
        <div className="space-y-6">
          <AddTrack emit={emit} />
          <Chat state={state} emit={emit} />
          <div className="hairline rounded-3xl bg-card p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><Users className="size-4" />Listeners</h3>
            <div className="flex flex-wrap gap-2">{state.members.map((m) => <span key={m.userId} className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1 text-xs">{m.isHost && <Crown className="size-3 text-amber-300" />}{m.displayName}</span>)}</div>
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
  const [d, setD] = useState("");
  useEffect(() => { const t = setTimeout(() => setD(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  const { data } = useApi<{ tracks: TrackDTO[] }>(d ? `search?type=tracks&q=${encodeURIComponent(d)}` : null);
  return (
    <div className="hairline space-y-3 rounded-3xl bg-card p-4">
      <h3 className="text-sm font-semibold">Add to the room</h3>
      <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search songs" aria-label="Search songs to add to room" className="h-10 w-full rounded-xl bg-white/[0.06] pl-9 pr-3 text-sm outline-none ring-1 ring-line focus:ring-accent" /></div>
      <div className="space-y-1">{data?.tracks.slice(0, 5).map((t) => (
        <button key={t.id} onClick={() => { emit("queue:add", { trackId: t.id }); toast.success(`Queued “${t.title}”`); setQ(""); }} className="flex w-full items-center gap-3 rounded-xl p-1.5 text-left hover:bg-white/[0.06]">
          <Cover src={t.coverUrl} alt="" className="size-9" rounded="rounded-md" /><span className="min-w-0 flex-1 truncate text-sm">{t.title} <span className="text-muted">· {t.artist.name}</span></span>
        </button>
      ))}</div>
    </div>
  );
}

function Chat({ state, emit }: { state: State; emit: (e: string, p?: Record<string, unknown>) => void }) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [state.chat.length]);
  return (
    <div className="hairline flex h-80 flex-col rounded-3xl bg-card p-4">
      <h3 className="mb-2 text-sm font-semibold">Chat</h3>
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto text-sm" aria-live="polite">
        {!state.chat.length && <p className="text-muted">Say hi 👋</p>}
        {state.chat.map((m) => <p key={m.id} className="break-words"><span className="font-semibold text-accent">{m.username}</span> {m.text}</p>)}
        <div ref={end} />
      </div>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { emit("chat:send", { text }); setText(""); } }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Message" aria-label="Chat message" className="h-10 flex-1 rounded-xl bg-white/[0.06] px-3 text-sm outline-none ring-1 ring-line focus:ring-accent" />
        <IconButton label="Send" type="submit"><Send className="size-4" /></IconButton>
      </form>
    </div>
  );
}
