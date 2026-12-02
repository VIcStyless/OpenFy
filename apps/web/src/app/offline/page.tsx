// SPDX-License-Identifier: AGPL-3.0-only
// Shown by the service worker when a page isn't available offline.
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg p-6 text-fg">
      <div className="max-w-md space-y-4 text-center">
        <svg viewBox="0 0 100 100" className="mx-auto size-16" aria-hidden>
          <circle cx="50" cy="50" r="50" fill="#A973FC" />
          <g fill="none" stroke="#fff" strokeLinecap="round">
            <path d="M19 36.5C36 29.5 64 27.5 84 44.5" strokeWidth="10.2" />
            <path d="M22.5 53.5C40 46 61 46.5 77.5 59" strokeWidth="8.8" />
            <path d="M26 68C40 62.5 56 63 69.5 73.5" strokeWidth="7.6" />
          </g>
        </svg>
        <h1 className="text-2xl font-black">You&apos;re offline</h1>
        <p className="text-sm text-muted">Streaming needs a connection. Your local files are stored on this device and keep playing offline (Local Files opens offline once you&apos;ve visited it on this device).</p>
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          {/* Full page loads on purpose: this page is shown by the service worker when offline. */}
          <a href="/local" className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-semibold text-bg">Open Local Files</a>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a real reload retries the network */}
          <a href="/" className="inline-flex h-10 items-center rounded-full px-5 text-sm font-semibold ring-1 ring-line">Try again</a>
        </div>
      </div>
    </main>
  );
}
