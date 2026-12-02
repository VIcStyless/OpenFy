"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Songs from the listener's own files (IndexedDB on this device) as a list anywhere in the app —
// search results, recommendations. They play through OpenFy's engine and never leave the device.
import { formatDuration, normalizeSearch } from "@openfy/shared";
import { HardDrive, ListEnd, ListPlus, Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { EqBars, Menu } from "@/components/music";
import { Cover, cn } from "@/components/ui";
import { listTracks, type LocalTrack } from "@/lib/local-db";
import { useMods } from "@/lib/mods";
import { fromLocal, usePlayer, type PlayContext } from "@/lib/player";
import { EditedMark } from "@/components/mods";

/** The local library's track metadata (loaded once per mount; files themselves stay in IndexedDB). */
export function useLocalLibrary(enabled = true) {
  const [tracks, setTracks] = useState<LocalTrack[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    listTracks().then((t) => alive && setTracks(t), () => alive && setTracks([]));
    const reload = () => void listTracks().then((t) => alive && setTracks(t), () => undefined);
    window.addEventListener("openfy:local-changed", reload);
    return () => { alive = false; window.removeEventListener("openfy:local-changed", reload); };
  }, [enabled]);
  return tracks;
}

/** Local songs matching every word of the query in title, artist, album, genre or file name. */
export function searchLocal(tracks: LocalTrack[], q: string): LocalTrack[] {
  const words = normalizeSearch(q).split(" ").filter(Boolean);
  if (!words.length) return [];
  return tracks.filter((t) => {
    const hay = ` ${normalizeSearch([t.title, t.artist, t.album, t.albumArtist, t.genre ?? "", t.fileName].join(" "))} `;
    return words.every((w) => hay.includes(` ${w}`) || hay.includes(w));
  });
}

const kbps = (t: LocalTrack) => (t.lossless ? "Lossless" : t.bitrate ? `${Math.round(t.bitrate / 1000)} kbps` : null);

export function LocalTrackList({ tracks, context, limit }: { tracks: LocalTrack[]; context: PlayContext; limit?: number }) {
  const current = usePlayer((s) => s.queue[s.index]);
  const status = usePlayer((s) => s.status);
  const playTracks = usePlayer((s) => s.playTracks);
  const toggle = usePlayer((s) => s.toggle);
  const addToQueue = usePlayer((s) => s.addToQueue);
  const shown = limit ? tracks.slice(0, limit) : tracks;
  const mods = useMods((m) => m.mods);
  return (
    <div role="list" className="@container space-y-0.5">
      {shown.map((t, i) => {
        const cur = current?.source === "local" && current.id === t.id;
        const playing = cur && status === "playing";
        const play = () => (cur ? toggle() : playTracks(tracks.map(fromLocal), i, context));
        const mod = mods[`local:${t.id}`];
        return (
          <div key={t.id} role="listitem" onDoubleClick={play} className={cn("group flex animate-rise items-center gap-3 rounded-xl p-2 transition hover:bg-white/[0.05]", cur && "bg-white/[0.04]")} style={{ animationDelay: `${Math.min(i, 14) * 25}ms` }}>
            <button onClick={play} aria-label={playing ? `Pause ${t.title}` : `Play ${t.title}`} className="relative shrink-0">
              <Cover src={mod?.cover ?? (t.hasCover ? `local-cover:${t.id}` : `/api/v1/art/album/${encodeURIComponent(t.album || t.id)}`)} alt="" className="aspect-square h-12" rounded="rounded-lg" />
              <span className={cn("absolute inset-0 grid place-items-center rounded-lg bg-black/50 transition", playing ? "opacity-100" : "opacity-0 group-hover:opacity-100")}>
                {playing ? <><EqBars className="group-hover:hidden" /><Pause className="hidden size-4 fill-current group-hover:block" /></> : <Play className="size-4 fill-current" />}
              </span>
            </button>
            <div className="min-w-0 flex-1">
              <button onClick={play} className={cn("block max-w-full truncate text-left text-sm font-medium", cur ? "text-accent" : "text-fg")}>{mod?.title ?? t.title}</button>
              <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
                <HardDrive className="size-3 shrink-0 text-[#22d3ee]" aria-label="On this device" />
                <span className="truncate">{mod?.artist ?? t.artist}{t.album ? ` · ${t.album}` : ""}</span>
                {mod && <EditedMark original={t} source="local" />}
              </p>
            </div>
            {kbps(t) && <span className="hidden shrink-0 rounded bg-white/[0.06] px-1.5 py-px text-[10px] font-semibold text-muted @lg:inline">{kbps(t)}</span>}
            <span className="hidden w-12 shrink-0 text-right text-xs tabular-nums text-muted @sm:block">{formatDuration(t.durationMs)}</span>
            <Menu items={[
              { label: "Play next", icon: <ListPlus />, onClick: () => addToQueue([fromLocal(t)], "next") },
              { label: "Add to queue", icon: <ListEnd />, onClick: () => addToQueue([fromLocal(t)], "end") },
            ]} />
          </div>
        );
      })}
    </div>
  );
}
