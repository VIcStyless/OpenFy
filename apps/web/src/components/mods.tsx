"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Editing custom mods (title, artist, cover — this device only) and the "edited" mark that keeps
// the original visible.
import { ImagePlus, PencilLine, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Cover, Dialog, Input, cn } from "@/components/ui";
import { shrinkImage, useMods } from "@/lib/mods";
import { toast } from "@/lib/toast";

const SOURCE_NAME: Record<string, string> = { catalog: "OpenFy", local: "your files", youtube: "YouTube Music", audius: "Audius", soundcloud: "SoundCloud" };

/** Small mark next to an edited song; its tooltip shows what the provider actually calls it. */
export function EditedMark({ original, source, className }: { original: { title: string; artist: string }; source: string; className?: string }) {
  return (
    <span title={`Shown with your edits. Original: “${original.title}” by ${original.artist} · ${SOURCE_NAME[source] ?? source}`} aria-label={`Edited by you; original title ${original.title} by ${original.artist}`} className={cn("inline-flex shrink-0 items-center gap-0.5 rounded bg-white/[0.08] px-1 py-px text-[10px] font-semibold text-muted", className)}>
      <PencilLine className="size-2.5" />edited
    </span>
  );
}

export function CustomizeDialog() {
  const target = useMods((s) => s.editing);
  const edit = useMods((s) => s.edit);
  const current = useMods((s) => (target ? s.mods[target.key] : undefined));
  const save = useMods((s) => s.set);
  const reset = useMods((s) => s.reset);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [cover, setCover] = useState<string | undefined>();
  useEffect(() => {
    setTitle(current?.title ?? "");
    setArtist(current?.artist ?? "");
    setCover(current?.cover);
  }, [target, current]);
  if (!target) return <Dialog open={false} onClose={() => edit(null)} title="Customize">{null}</Dialog>;
  const close = () => edit(null);
  return (
    <Dialog open={!!target} onClose={close} title="Customize how this song looks">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(target.key, { title, artist, cover }); toast.success("Saved on this device"); close(); }}>
        <div className="flex items-center gap-4">
          <Cover src={cover ?? target.coverUrl} alt="" className="size-24 shrink-0 shadow-lg" rounded="rounded-xl" />
          <div className="space-y-2">
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-semibold transition hover:bg-white/15">
              <ImagePlus className="size-4" />Choose a cover
              <input type="file" accept="image/*" className="sr-only" aria-label="Choose a custom cover" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { setCover(await shrinkImage(f)); } catch (err) { toast.error(err); } }} />
            </label>
            {cover && <button type="button" onClick={() => setCover(undefined)} className="flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-fg"><RotateCcw className="size-3.5" />Original cover</button>}
          </div>
        </div>
        <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={target.title} maxLength={200} />
        <Input label="Artist" value={artist} onChange={(e) => setArtist(e.target.value)} placeholder={target.artist} maxLength={200} />
        <p className="text-xs text-muted">Only changes how the song looks for you on this device. The audio and the original details on {SOURCE_NAME[target.source] ?? target.source} stay as they are, and an “edited” mark shows the original.</p>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" className="flex-1">Save</Button>
          {current && <Button type="button" variant="ghost" onClick={() => { reset(target.key); toast.info("Back to the original"); close(); }}>Reset</Button>}
        </div>
      </form>
    </Dialog>
  );
}
