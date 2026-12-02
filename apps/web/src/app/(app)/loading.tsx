// SPDX-License-Identifier: AGPL-3.0-only
// Shown while a page's code loads during navigation (the player and sidebar stay put).
export default function Loading() {
  return (
    <div className="space-y-8 pt-2" aria-busy="true" aria-label="Loading">
      <div className="shimmer h-10 w-64 rounded-xl bg-white/[0.06]" />
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="shimmer h-16 rounded-xl bg-white/[0.06]" />)}</div>
      <div className="shimmer h-56 rounded-3xl bg-white/[0.06]" />
      <div className="flex gap-4 overflow-hidden">{Array.from({ length: 6 }, (_, i) => <div key={i} className="shimmer h-56 w-44 shrink-0 rounded-2xl bg-white/[0.06]" />)}</div>
    </div>
  );
}
