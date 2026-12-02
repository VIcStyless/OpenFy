"use client";
// SPDX-License-Identifier: AGPL-3.0-only

import { CustomizeDialog } from "./mods";
import { CommandPalette } from "./command-palette";
import { reportClientError } from "@/lib/report-error";
import type { PlaylistDTO, ThemeDef } from "@openfy/shared";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Info, Plus, Puzzle, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, useApi } from "@/lib/api";
import { applyAppearance, resolveAppearance, selectedTheme } from "@/lib/appearance";
import { getEngine, usePlayer } from "@/lib/player";
import { startPlugins, usePlugins } from "@/lib/plugins";
import { useMe } from "@/lib/session";
import { useDialogs, useLikes } from "@/lib/stores";
import { toast, useToasts } from "@/lib/toast";
import { PwaSupport } from "./pwa";
import { Button, Cover, Dialog, Empty, Input, Select, Textarea, cn } from "./ui";

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-36 z-[100] flex flex-col items-center gap-2 px-4 lg:bottom-28">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            className="hairline pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl bg-elevated px-4 py-3 text-sm shadow-2xl shadow-black/50"
          >
            {t.tone === "error" ? <XCircle className="size-4 shrink-0 text-danger" /> : t.tone === "success" ? <CheckCircle2 className="size-4 shrink-0 text-success" /> : <Info className="size-4 shrink-0 text-accent" />}
            <div className="min-w-0">
              {t.title && <p className="text-xs font-semibold text-muted">{t.title}</p>}
              <p>{t.text}</p>
            </div>
            {t.action && <button onClick={() => { t.action!.onClick(); dismiss(t.id); }} className="ml-2 shrink-0 font-semibold text-accent hover:underline">{t.action.label}</button>}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function AddToPlaylistDialog() {
  const ids = useDialogs((s) => s.addToPlaylist);
  const close = useDialogs((s) => s.close);
  const { data, mutate } = useApi<{ items: PlaylistDTO[] }>(ids ? "playlists" : null);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const split = () => {
    const trackIds: string[] = [];
    const world: { provider: string; id: string }[] = [];
    for (const id of ids ?? []) {
      const m = /^world:(audius|youtube):(.+)$/.exec(id);
      if (m) world.push({ provider: m[1]!, id: m[2]! });
      else trackIds.push(id);
    }
    return { trackIds, world };
  };
  const add = async (p: PlaylistDTO) => {
    setBusy(true);
    try {
      const r = await api<{ added: number }>(`playlists/${p.id}/tracks`, { body: split() });
      toast.success(r.added ? `Added to ${p.title}` : "Nothing added");
      close("addToPlaylist");
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const create = async () => {
    if (!title.trim()) return;
    setBusy(true);
    try {
      const { trackIds, world } = split();
      const { playlist } = await api<{ playlist: PlaylistDTO }>("playlists", { body: { title: title.trim(), trackIds } });
      if (world.length) await api(`playlists/${playlist.id}/tracks`, { body: { world } });
      toast.success(`Created "${title.trim()}"`);
      setTitle("");
      void mutate();
      close("addToPlaylist");
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const editable = data?.items.filter((p) => !p.isSmart) ?? [];
  return (
    <Dialog open={!!ids} onClose={() => close("addToPlaylist")} title={`Add ${ids?.length === 1 ? "song" : `${ids?.length} songs`} to playlist`}>
      <form className="mb-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <Input placeholder="New playlist name" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="New playlist name" maxLength={100} />
        <Button type="submit" variant="primary" icon={<Plus className="size-4" />} disabled={!title.trim()} loading={busy}>Create</Button>
      </form>
      <div className="max-h-80 space-y-1 overflow-y-auto">
        {editable.map((p) => (
          <button key={p.id} disabled={busy} onClick={() => void add(p)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-white/[0.06]">
            <Cover src={p.coverUrl} alt="" className="size-10" rounded="rounded-md" />
            <span><span className="block text-sm font-medium">{p.title}</span><span className="text-xs text-muted">{p.trackCount} tracks</span></span>
          </button>
        ))}
        {data && !editable.length && <p className="p-2 text-sm text-muted">You don&apos;t have any playlists yet — create one above.</p>}
      </div>
    </Dialog>
  );
}

function ReportDialog() {
  const report = useDialogs((s) => s.report);
  const close = useDialogs((s) => s.close);
  const [reason, setReason] = useState("copyright");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!report) return;
    setBusy(true);
    try {
      await api("reports", { body: { targetType: report.targetType, targetId: report.targetId, reason, details } });
      toast.success("Thanks — our moderators will review it.");
      setDetails("");
      close("report");
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  return (
    <Dialog open={!!report} onClose={() => close("report")} title={`Report “${report?.label ?? ""}”`}>
      <div className="space-y-4">
        <Select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
          <option value="copyright">Copyright / licensing problem</option>
          <option value="abuse">Abusive or hateful content</option>
          <option value="spam">Spam or misleading</option>
          <option value="explicit">Unmarked explicit content</option>
          <option value="other">Something else</option>
        </Select>
        <Textarea label="Details (optional)" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} placeholder="Help moderators understand the problem. For copyright, say who owns the rights." />
        <Button variant="primary" className="w-full" loading={busy} onClick={() => void submit()}>Send report</Button>
      </div>
    </Dialog>
  );
}

const SHORTCUTS: [string, string][] = [
  ["Space", "Play / pause"], ["← / →", "Seek 5 seconds"], ["Shift + ← / →", "Previous / next track"], ["↑ / ↓", "Volume"],
  ["0 – 9", "Jump to 0 – 90% of the song"], ["M", "Mute"], ["S", "Smart shuffle"], ["R", "Repeat mode"], ["L", "Like current track"],
  ["Q", "Toggle queue"], ["Y", "Toggle lyrics"], ["N", "Now Playing"], ["F", "Full screen player"],
  ["Ctrl / ⌘ + K", "Command palette: go anywhere, play, search"], ["P", "Plugin commands"], ["/", "Search"], ["?", "This help"],
];

function ShortcutsDialog() {
  const open = useDialogs((s) => s.shortcuts);
  const close = useDialogs((s) => s.close);
  return (
    <Dialog open={open} onClose={() => close("shortcuts")} title="Keyboard shortcuts">
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        {SHORTCUTS.map(([k, v]) => (
          <div key={k} className="contents"><dt><kbd className="rounded-md border border-line bg-white/5 px-2 py-0.5 text-xs">{k}</kbd></dt><dd className="text-muted">{v}</dd></div>
        ))}
      </dl>
    </Dialog>
  );
}

function PluginPalette() {
  const { paletteOpen, setPalette, commands, run } = usePlugins();
  const router = useRouter();
  return (
    <Dialog open={paletteOpen} onClose={() => setPalette(false)} title="Plugin commands">
      {commands.length ? (
        <div className="space-y-1">
          {commands.map((c) => (
            <button key={`${c.pluginId}:${c.id}`} onClick={() => { run(c); setPalette(false); }} className="flex w-full items-center gap-3 rounded-xl p-3 text-left text-sm hover:bg-white/[0.06]">
              <Puzzle className="size-4 text-accent" />
              <span>{c.label}<span className="block text-xs text-muted">{c.pluginId}</span></span>
            </button>
          ))}
        </div>
      ) : (
        <Empty icon={<Puzzle className="size-5" />} title="No plugin commands" action={<Button size="sm" onClick={() => { setPalette(false); router.push("/settings#plugins"); }}>Manage plugins</Button>}>
          Enable a plugin such as Sleep Timer in Settings → Plugins.
        </Empty>
      )}
    </Dialog>
  );
}

function KeyboardShortcuts() {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // Single-key shortcuts never fire while a modal dialog (e.g. the command palette) is open.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) {
        if (e.key === "Escape") el.blur();
        return;
      }
      if (el.closest("[role=dialog]")) return;
      const p = usePlayer.getState();
      const handled = () => e.preventDefault();
      switch (e.key) {
        case " ": handled(); p.toggle(); break;
        case "ArrowRight": handled(); if (e.shiftKey) p.next(); else p.seek(Math.min(p.duration, p.position + 5)); break;
        case "ArrowLeft": handled(); if (e.shiftKey) p.previous(); else p.seek(Math.max(0, p.position - 5)); break;
        case "ArrowUp": handled(); p.setVolume(Math.min(1, p.volume + 0.05)); break;
        case "ArrowDown": handled(); p.setVolume(Math.max(0, p.volume - 0.05)); break;
        case "m": case "M": p.toggleMute(); break;
        case "s": case "S": p.toggleShuffle(); toast.info(usePlayer.getState().shuffle ? "Shuffle on" : "Shuffle off"); break;
        case "r": case "R": p.cycleRepeat(); toast.info(`Repeat: ${usePlayer.getState().repeat}`); break;
        case "q": case "Q": p.setPanel("queue"); break;
        case "y": case "Y": p.setPanel("lyrics"); break;
        case "n": case "N": router.push("/now-playing"); break;
        case "0": case "1": case "2": case "3": case "4": case "5": case "6": case "7": case "8": case "9":
          if (p.duration > 0) { handled(); p.seek((Number(e.key) / 10) * p.duration); }
          break;
        case "f": case "F": router.push("/now-playing?fs=1"); break;
        case "p": case "P": usePlugins.getState().setPalette(true); break;
        case "l": case "L": {
          const t = p.queue[p.index];
          if (t?.source === "catalog") {
            const st = useLikes.getState();
            void st.toggle(t.id, st.overrides[t.id] ?? false);
          }
          break;
        }
        case "/": handled(); router.push("/search"); setTimeout(() => document.getElementById("global-search")?.focus(), 50); break;
        case "?": useDialogs.getState().open({ shortcuts: true }); break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);
  return null;
}

/** Applies the signed-in user's saved settings (playback defaults, theme, motion) and media keys. */
function SettingsSync() {
  const { me, loading } = useMe();
  const { data: themes } = useApi<{ items: ThemeDef[] }>("themes");
  useEffect(() => {
    if (loading) return;
    usePlayer.getState().applySettings(me?.settings ?? {}, !!me);
  }, [me, loading]);
  useEffect(() => {
    if (loading || !themes) return;
    let guestTheme = "midnight";
    try { guestTheme = localStorage.getItem("openfy:theme") ?? guestTheme; } catch { /* storage unavailable */ }
    const s = me?.settings ?? { theme: guestTheme, customTheme: null, accent: null, density: "default" as const };
    applyAppearance(resolveAppearance(selectedTheme(s, themes.items), s.accent, s.density));
    document.documentElement.classList.toggle("reduce-motion", !!me?.settings.reduceMotion);
  }, [me, loading, themes]);
  useEffect(() => {
    // Uncaught errors and rejected promises go to the admin error log (message and path only).
    const onError = (e: ErrorEvent) => reportClientError(e.error ?? e.message, "error");
    const onRejection = (e: PromiseRejectionEvent) => reportClientError(e.reason, "rejection");
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => { window.removeEventListener("error", onError); window.removeEventListener("unhandledrejection", onRejection); };
  }, []);
  useEffect(() => {
    startPlugins();
    if (!("mediaSession" in navigator)) return;
    const p = () => usePlayer.getState();
    navigator.mediaSession.setActionHandler("play", () => p().play());
    navigator.mediaSession.setActionHandler("pause", () => p().pause());
    navigator.mediaSession.setActionHandler("nexttrack", () => p().next());
    navigator.mediaSession.setActionHandler("previoustrack", () => p().previous());
    navigator.mediaSession.setActionHandler("seekto", (d) => d.seekTime != null && p().seek(d.seekTime));
    navigator.mediaSession.setActionHandler("seekbackward", (d) => p().seek(Math.max(0, p().position - (d.seekOffset ?? 10))));
    navigator.mediaSession.setActionHandler("seekforward", (d) => p().seek(Math.min(p().duration || Infinity, p().position + (d.seekOffset ?? 10))));
    // Restore last session paused at its position (no autoplay).
    const s = p();
    if (s.queue.length && s.status === "idle") usePlayer.setState({ duration: (s.queue[s.index]?.durationMs ?? 0) / 1000 });
    void getEngine;
  }, []);
  return null;
}

export function GlobalProviders() {
  return (
    <>
      <Toaster />
      <AddToPlaylistDialog />
      <ReportDialog />
      <ShortcutsDialog />
      <CustomizeDialog />
      <CommandPalette />
      <PluginPalette />
      <KeyboardShortcuts />
      <SettingsSync />
      <PwaSupport />
    </>
  );
}

export { cn };
