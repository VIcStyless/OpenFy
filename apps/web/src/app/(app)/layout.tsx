// SPDX-License-Identifier: AGPL-3.0-only
import { Suspense } from "react";
import { EmbedDock } from "@/components/embed-dock";
import { EmbedColumn, EmbedStrip, PlayerBar, RightPanel } from "@/components/player-bar";
import { GlobalProviders } from "@/components/providers";
import { MainScroll, MobileNav, Sidebar, TopBar } from "@/components/shell";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh flex-col bg-bg">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-full focus:bg-fg focus:px-4 focus:py-2 focus:text-bg">Skip to content</a>
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <div className="hairline relative m-0 flex min-w-0 flex-1 flex-col overflow-hidden bg-surface lg:my-2 lg:rounded-2xl">
          <div className="aurora pointer-events-none absolute inset-x-0 top-0 h-96" />
          <MainScroll>
            <Suspense><TopBar /></Suspense>
            <div className="relative px-4 pb-12 sm:px-6">{children}</div>
          </MainScroll>
        </div>
        <RightPanel />
        <EmbedColumn />
      </div>
      <EmbedStrip />
      <PlayerBar />
      <MobileNav />
      <EmbedDock />
      <GlobalProviders />
    </div>
  );
}
