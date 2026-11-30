// SPDX-License-Identifier: AGPL-3.0-only
import { TAGLINE } from "@openfy/shared";
import { Logo } from "@/components/shell";
import { Toaster } from "@/components/providers";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="aurora grid min-h-dvh overflow-y-auto lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden p-12 lg:flex">
        <Logo gid="ofy-logo-auth" />
        <div className="space-y-6">
          <h1 className="text-6xl font-black leading-[0.95] tracking-tight"><span className="text-gradient">{TAGLINE}</span></h1>
          <p className="max-w-md text-lg text-muted">An open-source, self-hostable home for music — with no lock-in, no dark patterns, and your data under your control.</p>
          <ul className="space-y-2 text-sm text-muted">
            <li>• Listening rooms, battles and real social discovery</li>
            <li>• Your Musical DNA, smart playlists and harmonic mixes</li>
            <li>• Play your own local files — they never leave your device</li>
          </ul>
        </div>
        <p className="text-xs text-muted">Free software · GNU AGPL-3.0</p>
      </div>
      <div className="flex items-center justify-center p-4 sm:p-8">
        <div className="glass hairline w-full max-w-md rounded-3xl p-6 sm:p-8">{children}</div>
      </div>
      <Toaster />
    </div>
  );
}
