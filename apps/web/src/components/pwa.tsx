"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Installable app support: registers the service worker (production builds), offers the browser's
// install prompt where it exists (Chrome, Edge, Android) and tells listeners when they go offline.

import { Download } from "lucide-react";
import { useEffect } from "react";
import { create } from "zustand";
import { toast } from "@/lib/toast";
import { cn } from "./ui";

interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

const useInstall = create<{ event: InstallEvent | null; installed: boolean }>(() => ({ event: null, installed: false }));

export function PwaSupport() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    const standalone = window.matchMedia("(display-mode: standalone)").matches;
    useInstall.setState({ installed: standalone });
    const onPrompt = (e: Event) => { e.preventDefault(); useInstall.setState({ event: e as InstallEvent }); };
    const onInstalled = () => { useInstall.setState({ event: null, installed: true }); toast.success("OpenFy is installed"); };
    const offline = () => toast.info("You're offline. Local files keep playing; streaming resumes when you're back.");
    const online = () => toast.success("Back online");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
  }, []);
  return null;
}

/** "Install app" button, shown only when the browser offers installation. */
export function InstallAppButton({ className }: { className?: string }) {
  const event = useInstall((s) => s.event);
  if (!event) return null;
  return (
    <button
      onClick={async () => {
        await event.prompt();
        const { outcome } = await event.userChoice;
        if (outcome === "accepted") useInstall.setState({ event: null });
      }}
      className={cn("flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-muted transition hover:bg-white/[0.04] hover:text-fg", className)}
    >
      <Download className="size-[18px] shrink-0" />Install app
    </button>
  );
}
