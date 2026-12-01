"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Expanded player + full-screen mode + OpenFy Visualizer.
import { PROVIDER_LABEL } from "@openfy/shared";
import { motion } from "framer-motion";
import { ChevronDown, Maximize, Minimize, Radio } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { LikeButton } from "@/components/music";
import { DetailsView, QueueList, Seekbar, SoundPanel, TransportControls, VolumeControl } from "@/components/player-bar";
import { Button, Cover, Empty, IconButton, Tabs, cn } from "@/components/ui";
import { Visualizer, type VizMode } from "@/components/visualizer";
import { artistHref, currentTrack, isExternal, usePlayer } from "@/lib/player";
import { useEmbedSlot } from "@/lib/embed-slot";
import { useMe } from "@/lib/session";

function NowPlayingInner() {
  const track = usePlayer(currentTrack);
  const startRadio = usePlayer((s) => s.startRadio);
  const playing = usePlayer((s) => s.status === "playing");
  const { me } = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const root = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<VizMode>("radial");
  const [side, setSide] = useState<"queue" | "sound" | "details">("queue");
  const [fs, setFs] = useState(false);

  useEffect(() => { if (me?.settings.visualizer) setMode(me.settings.visualizer); }, [me]);
  useEffect(() => {
    const onFs = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);
  // The whole document goes full screen (not just this page) so the official YouTube player,
  // which lives outside this subtree, stays visible on top.
  const enterFs = () => document.documentElement.requestFullscreen?.().catch(() => undefined);
  const yt = track?.source === "youtube";
  const setSlot = useEmbedSlot((st) => st.setSlot);
  const slotRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!yt) return;
    setSlot(slotRef.current);
    return () => setSlot(null);
  }, [yt, setSlot, track?.key]);
  useEffect(() => {
    if (params.get("fs") !== "1") return;
    // Browsers require a user gesture for fullscreen; the F key / button counts when it led here.
    const t = setTimeout(enterFs, 50);
    return () => clearTimeout(t);
  }, [params]);

  if (!track) return <div className="pt-10"><Empty title="Nothing is playing" action={<Link href="/explore" className="text-sm font-semibold text-accent">Find something to play →</Link>}>Start any song and come back for the full experience.</Empty></div>;

  return (
    <div ref={root} className={cn("relative isolate -mx-4 -mt-16 min-h-[calc(100dvh-10rem)] overflow-hidden px-4 pt-16 sm:-mx-6 sm:px-6", fs && "fixed inset-0 z-[55] !m-0 flex min-h-dvh flex-col overflow-y-auto bg-bg p-8")}>
      <div className="pointer-events-none absolute inset-0 -z-10 opacity-40"><Cover src={track.coverUrl} alt="" className="animate-drift size-full scale-150 blur-3xl" rounded="" /></div>
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-bg/30 via-bg/70 to-bg" />
      <div className="flex items-center justify-between py-2">
        <IconButton label="Close" onClick={() => (fs ? document.exitFullscreen() : router.back())}><ChevronDown className="size-5" /></IconButton>
        {yt ? <span className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">YouTube Music</span> : <Tabs<VizMode> value={mode} onChange={setMode} tabs={[{ id: "radial", label: "Radial" }, { id: "bars", label: "Bars" }, { id: "wave", label: "Wave" }]} />}
        <IconButton label={fs ? "Exit full screen" : "Full screen"} onClick={() => (fs ? void document.exitFullscreen() : enterFs())}>{fs ? <Minimize className="size-5" /> : <Maximize className="size-5" />}</IconButton>
      </div>
      <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-8 pb-10", fs ? "flex-1 grid-cols-1 items-center" : "xl:grid-cols-[minmax(0,1fr)_22rem]")}>
        <div className="flex flex-col items-center gap-6">
          {yt ? (
            // YouTube songs: the official player appears here, in place of the cover art.
            <motion.div key={track.key} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", bounce: 0.25, duration: 0.6 }} className="w-full max-w-[min(118vh,56rem)]">
              <div ref={slotRef} className="aspect-video w-full rounded-3xl bg-black/40" />
            </motion.div>
          ) : (
          <div className="relative aspect-square w-full max-w-[min(70vh,34rem)]">
            {!isExternal(track) && <Visualizer mode={mode} className={cn("absolute", mode === "radial" ? "inset-[-12%] size-[124%]" : "inset-x-[-12%] inset-y-0 h-full w-[124%]")} />}
            <motion.div
              key={track.key}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: playing ? [1, 1.025, 1] : 1 }}
              transition={playing ? { scale: { duration: (60 / (track.bpm || 100)) * 2, repeat: Infinity, ease: "easeInOut" }, opacity: { duration: 0.4 } } : { type: "spring", bounce: 0.3, duration: 0.6 }}
              className={cn("absolute transition-[inset]", mode === "radial" && !isExternal(track) ? "inset-[24%]" : "inset-[10%]")}
            >
              <Cover src={track.coverUrl} alt={track.title} className={cn("size-full shadow-2xl shadow-black/70", mode === "radial" && !isExternal(track) && "!rounded-full")} rounded={mode === "radial" && !isExternal(track) ? "rounded-full" : "rounded-3xl"} priority />
            </motion.div>
          </div>
          )}
          {isExternal(track) && (
            <p className="max-w-md text-center text-xs text-muted">
              {yt ? "YouTube Music songs play through YouTube's official player, shown above." : `Playing in ${PROVIDER_LABEL[track.source]}'s player (bottom right).`} The visualizer, equalizer and crossfade work with OpenFy uploads, Audius and your local files.
            </p>
          )}
          <div className="flex w-full max-w-xl items-center gap-4">
            <motion.div key={track.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="min-w-0 flex-1">
              <h1 className="truncate text-2xl font-black sm:text-3xl">{track.title}</h1>
              <p className="truncate text-muted">{artistHref(track) ? <Link href={artistHref(track)!} className="hover:underline">{track.artist}</Link> : track.artist}{track.album ? ` · ${track.album}` : ""}</p>
            </motion.div>
            {track.source === "catalog" && <LikeButton track={{ id: track.id }} size="md" />}
          </div>
          <div className="w-full max-w-xl space-y-3">
            <Seekbar />
            <TransportControls size="lg" />
            <div className="flex items-center justify-between">
              <VolumeControl />
              {track.source === "catalog" && <Button size="sm" variant="ghost" icon={<Radio className="size-4" />} onClick={() => void startRadio({ type: "track", id: track.id, label: `${track.title} Radio` })}>Go to radio</Button>}
            </div>
          </div>
        </div>
        {!fs && (
          <aside className="glass hairline h-fit rounded-3xl p-4">
            <Tabs<"queue" | "sound" | "details"> className="mb-4" value={side} onChange={setSide} tabs={[{ id: "queue", label: "Queue" }, { id: "sound", label: "Sound" }, { id: "details", label: "Details" }]} />
            <div className="max-h-[60vh] overflow-y-auto">{side === "queue" ? <QueueList /> : side === "sound" ? <SoundPanel /> : <DetailsView />}</div>
          </aside>
        )}
      </div>
    </div>
  );
}

export default function NowPlayingPage() {
  return <Suspense><NowPlayingInner /></Suspense>;
}
