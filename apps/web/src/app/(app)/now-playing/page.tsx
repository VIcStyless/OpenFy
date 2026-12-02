"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Expanded player + full-screen mode + OpenFy Visualizer.
import { PROVIDER_LABEL } from "@openfy/shared";
import { motion } from "framer-motion";
import { ChevronDown, ExternalLink, Maximize, MicVocal, Minimize, PencilLine } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { LyricsView } from "@/components/lyrics";
import { DetailsView, QueueList, Seekbar, SoundPanel, TransportControls, VolumeControl } from "@/components/player-bar";
import { RelatedList, StartRadioButton } from "@/components/related";
import { PoweredBySoundCloud } from "@/components/soundcloud";
import { CurrentTrackActions } from "@/components/track-actions";
import { EditedMark } from "@/components/mods";
import { modKey, useDisplay, useMods } from "@/lib/mods";
import { Cover, Empty, IconButton, Tabs, cn } from "@/components/ui";
import { ArtBackdrop, VIZ_MODES, Visualizer, type VizMode } from "@/components/visualizer";
import { artistHref, currentTrack, isExternal, usePlayer } from "@/lib/player";
import { useEmbedSlot } from "@/lib/embed-slot";
import { useMe } from "@/lib/session";

function NowPlayingInner() {
  const track = usePlayer(currentTrack);
  const shown = useDisplay(track ? modKey(track) : null, track ?? { title: "", artist: "", coverUrl: "" });
  const editMod = useMods((m) => m.edit);
  const playing = usePlayer((s) => s.status === "playing");
  const { me } = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const root = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<VizMode>("radial");
  const [side, setSide] = useState<"queue" | "related" | "sound" | "details">("queue");
  const [fs, setFs] = useState(false);
  // "lyrics" shows the lyrics beside the art (or the YouTube video, which stays visible).
  const [view, setView] = useState<"art" | "lyrics">("art");
  useEffect(() => {
    try { if (localStorage.getItem("ofy-np-view") === "lyrics") setView("lyrics"); } catch { /* storage unavailable */ }
  }, []);
  const toggleView = () => {
    const v = view === "art" ? "lyrics" : "art";
    setView(v);
    try { localStorage.setItem("ofy-np-view", v); } catch { /* storage unavailable */ }
  };
  const lyricsOn = view === "lyrics";
  // One lyrics view at a time: beside the art on large screens, under it on small ones.
  const [desktop, setDesktop] = useState(false);
  const [coarse, setCoarse] = useState(false);
  useEffect(() => { setCoarse(window.matchMedia("(pointer: coarse)").matches); }, []);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setDesktop(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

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
      <ArtBackdrop src={track.coverUrl} reactive={!isExternal(track)} />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-bg/30 via-bg/70 to-bg" />
      <div className="flex items-center justify-between py-2">
        <IconButton label="Close" onClick={() => (fs ? document.exitFullscreen() : router.back())}><ChevronDown className="size-5" /></IconButton>
        {yt ? <span className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">YouTube Music</span> : <div className="no-scrollbar min-w-0 overflow-x-auto"><Tabs<VizMode> value={mode} onChange={setMode} tabs={VIZ_MODES} /></div>}
        <div className="flex items-center gap-1">
          <IconButton label={lyricsOn ? "Hide lyrics" : "Show lyrics"} active={lyricsOn} onClick={toggleView}><MicVocal className="size-5" /></IconButton>
          <IconButton label={fs ? "Exit full screen" : "Full screen"} onClick={() => (fs ? void document.exitFullscreen() : enterFs())}>{fs ? <Minimize className="size-5" /> : <Maximize className="size-5" />}</IconButton>
        </div>
      </div>
      <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-8 pb-10", fs && "flex-1 items-center", lyricsOn ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-12" : !fs && "xl:grid-cols-[minmax(0,1fr)_22rem]")}>
        <div className="flex flex-col items-center gap-6">
          {yt ? (
            // YouTube songs: the official player appears here, square like the cover art it replaces.
            <motion.div key={track.key} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", bounce: 0.25, duration: 0.6 }} className={cn("w-full", lyricsOn ? "max-w-[min(52vh,26rem)]" : "max-w-[min(70vh,34rem)]")}>
              <div ref={slotRef} className="aspect-square w-full rounded-3xl bg-black/40" />
            </motion.div>
          ) : (
          <motion.div
            // On touch screens, swipe the artwork left/right for the next/previous song.
            drag={coarse ? "x" : false}
            dragSnapToOrigin
            dragElastic={0.3}
            dragConstraints={{ left: 0, right: 0 }}
            onDragEnd={(_, info) => { if (info.offset.x < -80) usePlayer.getState().next(); else if (info.offset.x > 80) usePlayer.getState().previous(); }}
            className={cn("relative aspect-square w-full touch-pan-y", lyricsOn ? "max-w-[min(52vh,26rem)]" : "max-w-[min(70vh,34rem)]")}
          >
            {!isExternal(track) && <Visualizer mode={mode} className={cn("absolute", mode === "radial" || mode === "particles" ? "inset-[-12%] size-[124%]" : "inset-x-[-12%] inset-y-0 h-full w-[124%]")} />}
            <motion.div
              key={track.key}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: playing ? [1, 1.025, 1] : 1 }}
              transition={playing ? { scale: { duration: (60 / (track.bpm || 100)) * 2, repeat: Infinity, ease: "easeInOut" }, opacity: { duration: 0.4 } } : { type: "spring", bounce: 0.3, duration: 0.6 }}
              className={cn("absolute transition-[inset]", (mode === "radial" || mode === "particles") && !isExternal(track) ? "inset-[24%]" : "inset-[10%]")}
            >
              <Cover src={shown.coverUrl} alt={shown.title} className={cn("size-full shadow-2xl shadow-black/70", (mode === "radial" || mode === "particles") && !isExternal(track) && "!rounded-full")} rounded={(mode === "radial" || mode === "particles") && !isExternal(track) ? "rounded-full" : "rounded-3xl"} priority />
            </motion.div>
          </motion.div>
          )}
          {lyricsOn && !desktop && <LyricsView track={track} variant="stage" className="h-[46vh] w-full" />}
          {isExternal(track) && (
            <p className="max-w-md text-center text-xs text-muted">
              {yt ? "YouTube Music songs play through YouTube's official player, shown above." : `Playing in ${PROVIDER_LABEL[track.source]}'s player (at the bottom of the sidebar, or above the player bar on phones).`} The visualizer, equalizer and crossfade work with OpenFy uploads, Audius and your local files.
            </p>
          )}
          <div className="flex w-full max-w-xl items-center gap-4">
            <motion.div key={track.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="min-w-0 flex-1">
              <h1 className="truncate text-2xl font-black sm:text-3xl">{shown.title}</h1>
              <p className="flex min-w-0 items-center gap-2 text-muted"><span className="truncate">{artistHref(track) ? <Link href={artistHref(track)!} className="hover:underline">{shown.artist}</Link> : shown.artist}{track.album ? ` · ${track.album}` : ""}</span>{shown.edited && <EditedMark original={track} source={track.source} />}</p>
            </motion.div>
            <CurrentTrackActions track={track} size="md" />
            <IconButton label="Customize how this song looks" size="md" onClick={() => editMod({ key: modKey(track), title: track.title, artist: track.artist, coverUrl: track.coverUrl, source: track.source })}><PencilLine className="size-4" /></IconButton>
          </div>
          {track.source === "soundcloud" && (
            // SoundCloud attribution: the uploader, a link to the track's page and SoundCloud's logo.
            <div className="flex w-full max-w-xl flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#ff5500]/[0.08] px-3 py-2 text-xs text-muted ring-1 ring-[#ff5500]/20">
              <span>On SoundCloud · uploaded by <span className="font-semibold text-fg">{track.artist}</span></span>
              <span className="flex items-center gap-2">
                {track.externalUrl && <a href={track.externalUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#ff7a33] hover:underline">Open on SoundCloud<ExternalLink className="size-3" /></a>}
                <PoweredBySoundCloud />
              </span>
            </div>
          )}
          <div className="w-full max-w-xl space-y-3">
            <Seekbar waveform />
            <TransportControls size="lg" />
            <div className="flex items-center justify-between">
              <VolumeControl />
              <StartRadioButton track={track} />
            </div>
          </div>
        </div>
        {lyricsOn && desktop ? (
          <LyricsView track={track} variant="stage" className={cn("w-full self-start lg:sticky lg:top-4", fs ? "h-[calc(100dvh-9rem)]" : "h-[calc(100dvh-14rem)]")} />
        ) : !fs && (
          <aside className="glass hairline h-fit rounded-3xl p-4">
            <Tabs<"queue" | "related" | "sound" | "details"> className="mb-4" value={side} onChange={setSide} tabs={[{ id: "queue", label: "Queue" }, { id: "related", label: "Related" }, { id: "sound", label: "Sound" }, { id: "details", label: "Details" }]} />
            <div className="max-h-[60vh] overflow-y-auto">{side === "queue" ? <QueueList /> : side === "related" ? <RelatedList track={track} /> : side === "sound" ? <SoundPanel /> : <DetailsView />}</div>
          </aside>
        )}
      </div>
    </div>
  );
}

export default function NowPlayingPage() {
  return <Suspense><NowPlayingInner /></Suspense>;
}
