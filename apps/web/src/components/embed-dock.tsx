"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// The official YouTube and SoundCloud players. Their audio can only play inside the providers'
// embedded players, which must stay visible (YouTube: at least 200×200 px, nothing on top of it).
// OpenFy keeps them as small as that allows and controls them from its own player bar — YouTube's
// own controls are hidden. On Now Playing the video takes the place of the cover art; elsewhere it
// is a small tile at the bottom of the sidebar (large screens) or beside the lyrics above the player
// bar (phones). The iframes are never unmounted, so playback survives navigation.

import { PROVIDER_LABEL, type ExternalProvider } from "@openfy/shared";
import { motion } from "framer-motion";
import { ExternalLink, Maximize2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { embeds } from "@/lib/embeds";
import { useEmbedSlot } from "@/lib/embed-slot";
import { isExternal, usePlayer } from "@/lib/player";
import { LyricsTicker } from "./lyrics";
import { cn } from "./ui";

const DOT: Record<ExternalProvider, string> = { youtube: "bg-[#ff3b30]", soundcloud: "bg-[#ff7a1a]", audius: "bg-[#cc0fe0]" };

export function ProviderDot({ provider, className }: { provider: ExternalProvider; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", DOT[provider], className)} />;
}

type Rect = { left: number; top: number; width: number; height: number };
type Mode = "slot" | "desk" | "mobile";

/** Tracks, every frame, the rectangle of the first of `places` that is on screen (CSS can hide one). */
function usePlaceRect(places: [Mode, HTMLElement | null][]) {
  const [placed, setPlaced] = useState<{ mode: Mode; rect: Rect } | null>(null);
  const els = places.filter((p): p is [Mode, HTMLElement] => !!p[1]);
  const key = els.map(([m]) => m).join("|");
  const ref = useRef(els);
  ref.current = els;
  useLayoutEffect(() => {
    if (!key) { setPlaced(null); return; }
    let raf = 0;
    let last = "";
    const tick = () => {
      const hit = ref.current.map(([mode, el]) => ({ mode, r: el.getBoundingClientRect() })).find(({ r }) => r.width > 0 && r.height > 0);
      const k = hit ? `${hit.mode}|${hit.r.left}|${hit.r.top}|${hit.r.width}|${hit.r.height}` : "";
      if (k !== last) {
        last = k;
        setPlaced(hit ? { mode: hit.mode, rect: { left: hit.r.left, top: hit.r.top, width: hit.r.width, height: hit.r.height } } : null);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [key]);
  return placed;
}

/** The embedded song playing now, and whether a page slot (Now Playing) is showing it. */
export function useDockState() {
  const track = usePlayer((s) => s.queue[s.index]);
  // "idle" = restored from a previous visit but not loaded yet: don't show an empty player.
  const idle = usePlayer((s) => s.status === "idle");
  const slot = useEmbedSlot((s) => s.slot);
  const ext = isExternal(track) && !idle ? track : null;
  return { ext, slotted: !!slot && ext?.source === "youtube" };
}

export function EmbedDock() {
  const yt = useRef<HTMLDivElement>(null);
  const sc = useRef<HTMLDivElement>(null);
  const { ext, slotted } = useDockState();
  const { slot, desk, mobile } = useEmbedSlot();
  const live = usePlaceRect(slotted ? [["slot", slot]] : [["desk", desk], ["mobile", mobile]]);
  // While fading out, stay where the player was instead of jumping to the fallback position.
  const lastPlaced = useRef(live);
  if (live) lastPlaced.current = live;
  const placed = ext ? live : lastPlaced.current;
  const mode = placed?.mode ?? null;
  const rect = placed?.rect;

  useEffect(() => {
    if (yt.current && sc.current) embeds.attach(yt.current, sc.current);
  }, []);

  return (
    <motion.aside
      aria-label={ext ? `${PROVIDER_LABEL[ext.source]} player` : undefined}
      aria-hidden={!ext}
      initial={false}
      animate={ext ? { opacity: 1, y: 0, scale: 1, visibility: "visible" } : { opacity: 0, y: 24, scale: 0.96, transitionEnd: { visibility: "hidden" } }}
      transition={{ type: "spring", bounce: 0.25, duration: 0.5 }}
      style={rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height, right: "auto", bottom: "auto" } : undefined}
      className={cn(
        "fixed z-[60] flex flex-col overflow-hidden bg-black",
        mode === "slot" ? "rounded-3xl shadow-2xl shadow-black/70" : "rounded-2xl",
        // Fallback before the layout has reserved a place (first frame): YouTube's minimum size.
        !mode && "bottom-[9.5rem] right-3 h-[200px] w-[200px] shadow-2xl shadow-black/60 lg:bottom-28 lg:right-4",
        !ext && "pointer-events-none",
      )}
    >
      <div ref={yt} className={cn("h-full w-full bg-black", ext?.source !== "youtube" && "hidden")} />
      <div ref={sc} className={cn("my-auto w-full", mode ? "h-full max-h-[200px]" : "h-[166px]", ext?.source !== "soundcloud" && "hidden")} />
    </motion.aside>
  );
}

/** A caption under the player's tile (outside it: nothing may cover the official player). */
function PlayerCaption({ provider, externalUrl, compact }: { provider: ExternalProvider; externalUrl?: string | null; compact?: boolean }) {
  const path = usePathname();
  return (
    <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-muted">
      <span className="flex min-w-0 items-center gap-1.5 truncate"><ProviderDot provider={provider} />{PROVIDER_LABEL[provider]}</span>
      <span className="flex shrink-0 items-center gap-0.5">
        {provider === "youtube" && path !== "/now-playing" && (
          <Link href="/now-playing" aria-label={compact ? "Expand" : undefined} className={cn("inline-flex items-center gap-1 rounded-full transition hover:bg-white/10 hover:text-fg", compact ? "p-1.5" : "px-2 py-1")}><Maximize2 className="size-3" />{!compact && "Expand"}</Link>
        )}
        {externalUrl && (
          <a href={externalUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open on ${PROVIDER_LABEL[provider]}`} className="inline-flex items-center rounded-full p-1.5 transition hover:bg-white/10 hover:text-fg"><ExternalLink className="size-3" /></a>
        )}
      </span>
    </div>
  );
}

/** Large screens: the place the sidebar reserves for the official player (240 × 200). */
export function EmbedTile() {
  const { ext, slotted } = useDockState();
  const setDesk = useEmbedSlot((s) => s.setDesk);
  if (!ext || slotted) return null;
  return (
    <div className="shrink-0 space-y-1">
      <div ref={setDesk} className="h-[200px] w-full rounded-2xl bg-black/40" />
      <PlayerCaption provider={ext.source} externalUrl={ext.externalUrl} />
    </div>
  );
}

/** Small screens: a 200 × 200 place above the player bar, with the current lyrics (or what's next) beside it. */
export function EmbedStrip() {
  const { ext, slotted } = useDockState();
  const setMobile = useEmbedSlot((s) => s.setMobile);
  const upNext = usePlayer((s) => s.queue[s.index + 1]);
  if (!ext || slotted) return null;
  return (
    <div className="flex gap-3 px-2 pb-1 lg:hidden">
      <div ref={setMobile} className="size-[200px] shrink-0 rounded-2xl bg-black/40" />
      <div className="flex min-w-0 flex-1 flex-col justify-between py-1">
        <LyricsTicker
          track={ext}
          className="min-w-0"
          fallback={upNext && (
            <p className="line-clamp-4 min-w-0 text-sm text-muted">
              <span className="block text-[11px] font-semibold uppercase tracking-wider">Up next</span>
              {upNext.title} · {upNext.artist}
            </p>
          )}
        />
        <PlayerCaption provider={ext.source} externalUrl={ext.externalUrl} compact />
      </div>
    </div>
  );
}

