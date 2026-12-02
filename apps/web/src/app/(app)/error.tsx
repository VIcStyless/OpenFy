"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// When a page crashes, the player and navigation keep working: only the page area shows this,
// with a retry. The error is reported to the admin error log (message and page path only).
import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { reportClientError } from "@/lib/report-error";

export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportClientError(error, "boundary", error.digest); }, [error]);
  return (
    <div className="grid min-h-[50vh] place-items-center px-4 text-center">
      <div className="max-w-md space-y-3">
        <p className="text-5xl font-black text-gradient">Oops</p>
        <h1 className="text-xl font-bold">This page hit a wrong note</h1>
        <p className="text-sm text-muted">Something went wrong while showing it. Your music keeps playing. Try again, or head home.</p>
        <div className="flex justify-center gap-2 pt-2">
          <button onClick={reset} className="inline-flex h-10 items-center gap-2 rounded-full bg-fg px-5 text-sm font-semibold text-bg"><RotateCcw className="size-4" />Try again</button>
          <Link href="/" className="inline-flex h-10 items-center rounded-full px-5 text-sm font-semibold ring-1 ring-line hover:bg-white/5">Home</Link>
        </div>
      </div>
    </div>
  );
}
