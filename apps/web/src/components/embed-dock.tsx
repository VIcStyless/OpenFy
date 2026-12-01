"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy's player for YouTube and SoundCloud songs. Their audio can only play inside the
// providers' official embedded players, which must stay visible — so the player is styled as part
// of OpenFy: on Now Playing the YouTube video takes the place of the cover art, and elsewhere it
// is a mini player with OpenFy's own controls. The iframes are never unmounted, so playback
// survives navigation.

import { PROVIDER_LABEL, type ExternalProvider } from "@openfy/shared";
import { AnimatePresence, motion } from "framer-motion";
import { ExternalLink, Maximize2, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { embeds } from "@/lib/embeds";
import { useEmbedSlot } from "@/lib/embed-slot";
import { artistHref, isExternal, usePlayer } from "@/lib/player";
import { cn } from "./ui";

const DOT: Record<ExternalProvider, string> = { youtube: "bg-[#ff3b30]", soundcloud: "bg-[#ff7a1a]", audius: "bg-[#cc0fe0]" };

export function ProviderDot({ provider, className }: { provider: ExternalProvider; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", DOT[provider], className)} />;
}

/** Tracks a slot element's on-screen rectangle every frame while it exists. */
function useSlotRect(slot: HTMLElement | null) {
  const [rect, setRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    if (!slot) { setRect(null); return; }
    let raf = 0;
    let last = "";
    const tick = () => {
      const r = slot.getBoundingClientRect();
      const key = `${r.left}|${r.top}|${r.width}|${r.height}`;
      if (key !== last) { last = key; setRect({ left: r.left, top: r.top, width: r.width, height: r.height }); }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [slot]);
  return rect;
}

export function EmbedDock() {
  const yt = useRef<HTMLDivElement>(null);
  const sc = useRef<HTMLDivElement>(null);
  const track = usePlayer((s) => s.queue[s.index]);
  // "idle" = restored from a previous visit but not loaded yet: don't show an empty player.
  const idle = usePlayer((s) => s.status === "idle");
  const playing = usePlayer((s) => s.status === "playing");
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const previous = usePlayer((s) => s.previous);
  const path = usePathname();
  const ext = isExternal(track) && !idle ? track : null;
  const slot = useEmbedSlot((s) => s.slot);
  const slotted = !!slot && ext?.source === "youtube";
  const rect = useSlotRect(slotted ? slot : null);

  useEffect(() => {
    if (yt.current && sc.current) embeds.attach(yt.current, sc.current);
  }, []);

  const label = ext ? `${PROVIDER_LABEL[ext.source]} player` : undefined;
  const progress = duration > 0 ? Math.min(100, (position / duration) * 100) : 0;

  return (
    <motion.aside
      aria-label={label}
      aria-hidden={!ext}
      initial={false}
      animate={ext ? { opacity: 1, y: 0, scale: 1, visibility: "visible" } : { opacity: 0, y: 24, scale: 0.96, transitionEnd: { visibility: "hidden" } }}
      transition={{ type: "spring", bounce: 0.25, duration: 0.5 }}
      style={slotted && rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height, right: "auto", bottom: "auto" } : undefined}
      className={cn(
        "fixed z-[60] overflow-hidden",
        slotted && rect
          ? "rounded-3xl shadow-2xl shadow-black/70"
          : "glass hairline bottom-[9.5rem] right-3 w-[min(360px,calc(100vw-1.5rem))] rounded-2xl shadow-2xl shadow-black/60 lg:bottom-28 lg:right-4",
        !ext && "pointer-events-none",
      )}
    >
      <div ref={yt} className={cn("w-full bg-black", slotted && rect ? "h-full" : "aspect-video min-h-[200px]", ext?.source !== "youtube" && "hidden")} />
      <div ref={sc} className={cn("h-[166px] w-full", ext?.source !== "soundcloud" && "hidden")} />
      {/* OpenFy's own controls under the official player (hidden when it fills the Now Playing slot). */}
      {ext && !(slotted && rect) && (
        <div className="relative px-3 pb-3 pt-2.5">
          <div className="absolute inset-x-0 top-0 h-0.5 bg-white/10"><div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${progress}%` }} /></div>
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={ext.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                  <p className="truncate text-sm font-semibold">{ext.title}</p>
                  <p className="flex items-center gap-1.5 truncate text-xs text-muted">
                    <ProviderDot provider={ext.source} />
                    {artistHref(ext) ? <Link href={artistHref(ext)!} className="truncate hover:text-fg hover:underline">{ext.artist}</Link> : <span className="truncate">{ext.artist}</span>}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>
            <button aria-label="Previous song" onClick={previous} className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-white/10 hover:text-fg"><SkipBack className="size-4 fill-current" /></button>
            <button aria-label={playing ? "Pause song" : "Play song"} onClick={toggle} className="grid size-9 place-items-center rounded-full bg-fg text-bg transition hover:scale-105 active:scale-95">
              {playing ? <Pause className="size-4 fill-current" /> : <Play className="size-4 translate-x-[1px] fill-current" />}
            </button>
            <button aria-label="Next song" onClick={() => next()} className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-white/10 hover:text-fg"><SkipForward className="size-4 fill-current" /></button>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
            {path !== "/now-playing" && ext.source === "youtube" ? (
              <Link href="/now-playing" className="inline-flex items-center gap-1 rounded-full px-2 py-1 transition hover:bg-white/10 hover:text-fg"><Maximize2 className="size-3" />Expand</Link>
            ) : <span />}
            {ext.externalUrl && (
              <a href={ext.externalUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full px-2 py-1 transition hover:bg-white/10 hover:text-fg">
                Open on {PROVIDER_LABEL[ext.source]} <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        </div>
      )}
    </motion.aside>
  );
}
