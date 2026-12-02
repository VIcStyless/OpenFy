"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy Wrapped — a story-style summary for the week, month or year.
import { GENRES, formatMinutes, type TrackDTO, type WorldTrackDTO } from "@openfy/shared";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, ImageDown, Share2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, Cover, Empty, Skeleton, Tabs } from "@/components/ui";
import { tzOffset, useApi } from "@/lib/api";
import { useMe } from "@/lib/session";
import { drawRecapCard, shareRecapCard } from "@/lib/recap-card";
import { toast } from "@/lib/toast";

interface Wrapped {
  label: string; totalMs: number; plays: number; uniqueTracks: number; uniqueArtists: number; discoveries: number; longestStreakDays: number; peakHour: number | null;
  persona: { name: string; blurb: string }; topTracks: { id: string; plays: number; track: TrackDTO | null; world: WorldTrackDTO | null }[]; topArtists: { id: string; name: string; imageUrl: string; ms: number }[];
  topGenres: { slug: string; share: number }[];
}
type Period = "week" | "month" | "year";

export default function WrappedPage() {
  const { me, loading } = useMe();
  const [period, setPeriod] = useState<Period>("month");
  const [i, setI] = useState(0);
  const { data } = useApi<{ wrapped: Wrapped }>(me ? `wrapped?period=${period}&tz=${tzOffset()}` : null);
  useEffect(() => setI(0), [period]);
  if (!loading && !me) return <div className="pt-6"><Empty title="Sign in to get your Wrapped" action={<Link href="/login?next=/wrapped" className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-semibold text-bg">Sign in</Link>} /></div>;
  const w = data?.wrapped;
  const genre = w?.topGenres[0] ? GENRES.find((g) => g.slug === w.topGenres[0]!.slug)?.name ?? w.topGenres[0].slug.replace(/^world:/, "") : null;
  const slides = w && w.plays ? [
    { bg: "from-accent to-fuchsia-700", body: <><p className="text-lg opacity-80">{w.label} on OpenFy</p><p className="mt-4 text-6xl font-black sm:text-8xl">{formatMinutes(w.totalMs)}</p><p className="mt-3 text-xl">of music across {w.plays} plays.</p></> },
    { bg: "from-cyan-500 to-indigo-700", body: <><p className="text-lg opacity-80">Your top artist</p>{w.topArtists[0] && <><Cover src={w.topArtists[0].imageUrl} alt="" className="mx-auto mt-6 size-40 shadow-2xl" rounded="rounded-full" /><p className="mt-5 text-5xl font-black">{w.topArtists[0].name}</p><p className="mt-2 opacity-80">{formatMinutes(w.topArtists[0].ms)} together</p></>}</> },
    { bg: "from-amber-500 to-rose-700", body: <><p className="text-lg opacity-80">Your top songs</p><ol className="mx-auto mt-6 max-w-sm space-y-3 text-left">{w.topTracks.map((t, k) => <li key={t.id} className="flex items-center gap-3"><span className="w-6 text-2xl font-black">{k + 1}</span><Cover src={t.track?.coverUrl ?? t.world!.artworkUrl} alt="" className="size-12" rounded="rounded-md" /><span className="min-w-0"><span className="block truncate font-bold">{t.track?.title ?? t.world!.title}</span><span className="block truncate text-sm opacity-80">{t.track?.artist.name ?? t.world!.artist} · {t.plays} plays</span></span></li>)}</ol></> },
    { bg: "from-emerald-500 to-teal-800", body: <><p className="text-lg opacity-80">You explored</p><p className="mt-4 text-7xl font-black">{w.uniqueTracks}</p><p className="text-xl">different songs by {w.uniqueArtists} artists</p><p className="mt-6 text-lg">{w.discoveries} were brand-new discoveries{genre ? `, mostly ${genre}` : ""}.</p></> },
    { bg: "from-violet-600 to-slate-900", body: <><p className="text-lg opacity-80">Your listening personality</p><p className="mt-4 text-5xl font-black sm:text-6xl">{w.persona.name}</p><p className="mt-3 text-xl opacity-90">{w.persona.blurb}</p><p className="mt-8 text-sm opacity-70">Longest streak: {w.longestStreakDays} days · Peak hour: {w.peakHour ?? "—"}:00</p></> },
  ] : [];
  const card = async () => {
    if (!w) return;
    try {
      const blob = await drawRecapCard({
        label: w.label, minutes: Math.round(w.totalMs / 60000), plays: w.plays, topArtist: w.topArtists[0]?.name ?? null,
        topTracks: w.topTracks.map((t) => ({ title: t.track?.title ?? t.world?.title ?? "", artist: t.track?.artist.name ?? t.world?.artist ?? "" })).filter((t) => t.title),
        genre, persona: w.persona.name, discoveries: w.discoveries, streak: w.longestStreakDays, host: location.host,
      });
      const how = await shareRecapCard(blob, `openfy-${period}-recap.png`);
      toast.success(how === "shared" ? "Shared" : "Recap card saved");
    } catch (e) { toast.error(e); }
  };
  const share = async () => {
    if (!w) return;
    const text = `My OpenFy Wrapped (${w.label}): ${formatMinutes(w.totalMs)} of music, top artist ${w.topArtists[0]?.name ?? "—"}, I'm "${w.persona.name}". 🎧`;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast.success("Copied to clipboard"); }
    } catch { /* user cancelled */ }
  };
  return (
    <div className="space-y-6 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-black">OpenFy Wrapped</h1>
        <Tabs<Period> value={period} onChange={setPeriod} tabs={[{ id: "week", label: "Week" }, { id: "month", label: "Month" }, { id: "year", label: "Year" }]} />
      </div>
      {!w ? <Skeleton className="h-[32rem]" /> : !w.plays ? <Empty title="Not enough listening yet">Come back after a few more songs.</Empty> : (
        <div className="mx-auto max-w-lg">
          <div className="mb-3 flex gap-1">{slides.map((_, k) => <button key={k} aria-label={`Slide ${k + 1}`} onClick={() => setI(k)} className={`h-1 flex-1 rounded-full ${k <= i ? "bg-fg" : "bg-snow/20"}`} />)}</div>
          <div className="relative aspect-[9/14] overflow-hidden rounded-[2rem] shadow-2xl">
            <AnimatePresence mode="wait">
              <motion.div key={`${period}-${i}`} initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.35 }} className={`absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br p-8 text-center text-snow ${slides[i]!.bg}`}>
                {slides[i]!.body}
              </motion.div>
            </AnimatePresence>
            <button aria-label="Previous slide" className="absolute inset-y-0 left-0 w-1/3" onClick={() => setI(Math.max(0, i - 1))} />
            <button aria-label="Next slide" className="absolute inset-y-0 right-0 w-1/3" onClick={() => setI(Math.min(slides.length - 1, i + 1))} />
          </div>
          <div className="mt-4 flex items-center justify-between">
            <Button size="sm" variant="ghost" icon={<ChevronLeft className="size-4" />} disabled={i === 0} onClick={() => setI(i - 1)}>Back</Button>
            <Button size="sm" variant="outline" icon={<Share2 className="size-4" />} onClick={() => void share()}>Share</Button>
            <Button size="sm" variant="primary" icon={<ImageDown className="size-4" />} onClick={() => void card()}>Recap card</Button>
            <Button size="sm" variant="ghost" disabled={i === slides.length - 1} onClick={() => setI(i + 1)}>Next<ChevronRight className="size-4" /></Button>
          </div>
        </div>
      )}
    </div>
  );
}
