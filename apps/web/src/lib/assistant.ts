"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// The music assistant in the browser: the conversation (kept in this tab only, sessionStorage —
// OpenFy's server doesn't store it), the streaming call to POST /api/v1/assistant, and the actions
// the assistant takes, which run here in the listener's own player.
import type { AssistantAction, AssistantEvent, AssistantRequest } from "@openfy/shared";
import { mutate as swrMutate } from "swr";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { fromWorld, usePlayer, type PlayerTrack } from "./player";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** Hidden notes sent back with the conversation (ids of songs the assistant found). */
  memory?: string;
  /** What the assistant did while answering ("Searching YouTube Music", …). */
  steps: string[];
  error?: string;
  pending?: boolean;
}

interface AssistantState {
  messages: ChatMessage[];
  busy: boolean;
  remaining: number | null;
  send: (text: string, context: AssistantRequest["context"], navigate: (href: string) => void) => Promise<void>;
  stop: () => void;
  clear: () => void;
}

let controller: AbortController | null = null;
let seq = 0;
const newId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

/** What's playing, as the assistant sees it. Local files stay private: never sent. */
export function assistantNowPlaying(t: PlayerTrack | null): NonNullable<AssistantRequest["context"]["nowPlaying"]> | null {
  if (!t || t.source === "local") return null;
  return { source: t.source, id: (t.externalId ?? t.id).slice(0, 200), title: t.title.slice(0, 300), artist: t.artist.slice(0, 300), durationMs: Math.max(0, Math.round(t.durationMs)) };
}

function runAction(a: AssistantAction, navigate: (href: string) => void) {
  const p = usePlayer.getState();
  if (a.type === "play") {
    const items = a.tracks.map(fromWorld);
    if (!items.length) return;
    if (a.mode === "now") p.playTracks(items, 0, { type: "assistant", label: a.label, href: "/assistant" });
    else p.addToQueue(items, a.mode === "next" ? "next" : "end");
  } else if (a.type === "player") {
    switch (a.action) {
      case "pause": p.pause(); break;
      case "resume": p.play(); break;
      case "next": p.next(); break;
      case "previous": p.previous(); break;
      case "shuffle_on": if (!p.shuffle) p.toggleShuffle(); break;
      case "shuffle_off": if (p.shuffle) p.toggleShuffle(); break;
      case "sleep_timer": p.setSleep(Math.min(240, Math.max(1, a.minutes ?? 30))); break;
      case "cancel_sleep_timer": p.setSleep(null); break;
    }
  } else if (a.type === "navigate" && a.href.startsWith("/") && !a.href.startsWith("//")) {
    navigate(a.href);
  }
}

export const useAssistant = create<AssistantState>()(
  persist(
    (set, get) => ({
      messages: [],
      busy: false,
      remaining: null,
      clear: () => { controller?.abort(); set({ messages: [], busy: false }); },
      stop: () => controller?.abort(),
      send: async (raw, context, navigate) => {
        const text = raw.trim().slice(0, 4000);
        if (!text || get().busy) return;
        const user: ChatMessage = { id: newId(), role: "user", text, steps: [] };
        const reply: ChatMessage = { id: newId(), role: "assistant", text: "", steps: [], pending: true };
        const history = [...get().messages.filter((m) => !m.error && m.text.trim()), user].slice(-23)
          .map((m) => ({ role: m.role, text: (m.memory ? `${m.text}\n\n${m.memory}` : m.text).slice(0, 6000) }));
        set({ messages: [...get().messages, user, reply], busy: true });
        const update = (patch: Partial<ChatMessage> | ((m: ChatMessage) => Partial<ChatMessage>)) =>
          set((s) => ({ messages: s.messages.map((m) => (m.id === reply.id ? { ...m, ...(typeof patch === "function" ? patch(m) : patch) } : m)) }));
        const ctrl = new AbortController();
        controller = ctrl;
        let playlistsChanged = false;
        const handle = (ev: AssistantEvent) => {
          switch (ev.type) {
            case "text": update((m) => ({ text: m.text + ev.delta })); break;
            case "tool":
              update((m) => ({ steps: m.steps.at(-1) === ev.label ? m.steps : [...m.steps, ev.label] }));
              if (ev.name === "create_playlist" || ev.name === "add_to_playlist") playlistsChanged = true;
              break;
            case "action": runAction(ev.action, navigate); break;
            case "memory": update({ memory: ev.text.slice(0, 3000) }); break;
            case "done": set({ remaining: ev.remaining }); break;
            case "error": update({ error: ev.message }); break;
          }
        };
        try {
          const res = await fetch("/api/v1/assistant", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: history, context }),
            signal: ctrl.signal,
          });
          if (!res.ok || !res.body) {
            const err = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
            update({ error: err?.error?.message ?? "The assistant couldn't answer. Try again." });
            return;
          }
          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
          let buf = "";
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += value;
            for (let nl = buf.indexOf("\n"); nl >= 0; nl = buf.indexOf("\n")) {
              const line = buf.slice(0, nl).trim();
              buf = buf.slice(nl + 1);
              if (!line) continue;
              try { handle(JSON.parse(line) as AssistantEvent); } catch { /* skip a malformed line */ }
            }
          }
        } catch {
          update((m) => (ctrl.signal.aborted ? { error: m.text ? undefined : "Stopped." } : { error: "The connection was lost. Try again." }));
        } finally {
          update({ pending: false });
          set({ busy: false });
          if (controller === ctrl) controller = null;
          if (playlistsChanged) void swrMutate((k) => typeof k === "string" && k.startsWith("/api/v1/playlists"));
        }
      },
    }),
    {
      name: "openfy:assistant",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (s) => ({ messages: s.messages.filter((m) => !m.pending).slice(-40) }),
    },
  ),
);
