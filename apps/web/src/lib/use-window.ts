"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Windowed rendering for long lists with fixed-height rows inside the app's main scroll area:
// only the rows near the viewport are rendered, with spacers above and below. Short lists render
// normally. No dependency needed.
import { useEffect, useRef, useState } from "react";

export function useWindowedList(count: number, rowHeight: number, { threshold = 150, overscan = 20 } = {}) {
  const ref = useRef<HTMLDivElement>(null);
  const enabled = count > threshold;
  const [range, setRange] = useState<[number, number]>([0, enabled ? Math.min(count, 60) : count]);
  useEffect(() => {
    if (!enabled) { setRange([0, count]); return; }
    const main = document.getElementById("main");
    const el = ref.current;
    if (!main || !el) return;
    const update = () => {
      const offset = main.getBoundingClientRect().top - el.getBoundingClientRect().top; // px of the list above the viewport
      const start = Math.max(0, Math.floor(offset / rowHeight) - overscan);
      const end = Math.min(count, Math.ceil((offset + main.clientHeight) / rowHeight) + overscan);
      setRange((p) => (p[0] === start && p[1] === end ? p : [start, Math.max(start, end)]));
    };
    update();
    main.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => { main.removeEventListener("scroll", update); window.removeEventListener("resize", update); };
  }, [count, rowHeight, enabled, overscan]);
  const start = Math.min(range[0], count), end = Math.min(range[1], count);
  return { ref, enabled, start, end, before: start * rowHeight, after: Math.max(0, count - end) * rowHeight };
}
