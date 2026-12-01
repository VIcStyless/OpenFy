"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Floating card that hosts the official YouTube / SoundCloud players while an external item is
// playing. It stays visible (provider terms forbid hidden players) and is never unmounted, so
// the iframes survive navigation.

import { PROVIDER_LABEL, type ExternalProvider } from "@openfy/shared";
import { motion } from "framer-motion";
import { ExternalLink, Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { embeds } from "@/lib/embeds";
import { isExternal, usePlayer } from "@/lib/player";
import { cn } from "./ui";

const DOT: Record<ExternalProvider, string> = { youtube: "bg-[#ff3b30]", soundcloud: "bg-[#ff7a1a]", audius: "bg-[#cc0fe0]" };

export function ProviderDot({ provider, className }: { provider: ExternalProvider; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", DOT[provider], className)} />;
}

export function EmbedDock() {
  const yt = useRef<HTMLDivElement>(null);
  const sc = useRef<HTMLDivElement>(null);
  const track = usePlayer((s) => s.queue[s.index]);
  // "idle" = restored from a previous visit but not loaded yet: don't show an empty player.
  const idle = usePlayer((s) => s.status === "idle");
  const [large, setLarge] = useState(false);
  const ext = isExternal(track) && !idle ? track : null;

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
      className={cn(
        "glass hairline fixed z-[60] overflow-hidden rounded-2xl shadow-2xl shadow-black/60",
        "bottom-[9.5rem] right-3 w-[min(356px,calc(100vw-1.5rem))] lg:bottom-28 lg:right-4",
        large && ext?.source === "youtube" && "lg:w-[560px]",
        !ext && "pointer-events-none",
      )}
    >
      <div className="flex h-9 items-center gap-2 px-3 text-xs">
        {ext && <ProviderDot provider={ext.source} />}
        <span className="min-w-0 flex-1 truncate font-medium text-muted">{ext ? `Playing from ${PROVIDER_LABEL[ext.source]}` : ""}</span>
        {ext?.source === "youtube" && (
          <button onClick={() => setLarge((v) => !v)} aria-label={large ? "Smaller player" : "Larger player"} title={large ? "Smaller player" : "Larger player"} className="hidden size-7 place-items-center rounded-full text-muted transition hover:bg-white/10 hover:text-fg lg:grid">
            {large ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </button>
        )}
        {ext?.externalUrl && (
          <a href={ext.externalUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-muted transition hover:bg-white/10 hover:text-fg">
            Open on {PROVIDER_LABEL[ext.source]} <ExternalLink className="size-3" />
          </a>
        )}
      </div>
      <div ref={yt} className={cn("aspect-video min-h-[200px] w-full bg-black", ext?.source !== "youtube" && "hidden")} />
      <div ref={sc} className={cn("h-[166px] w-full", ext?.source !== "soundcloud" && "hidden")} />
    </motion.aside>
  );
}
