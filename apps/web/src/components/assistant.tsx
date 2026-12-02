"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// The music assistant's chat: on its own page (/assistant) and in the side panel on large screens.

import { ArrowUp, Check, Loader2, RotateCcw, Sparkles, Square } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useApi } from "@/lib/api";
import { assistantNowPlaying, useAssistant, type ChatMessage } from "@/lib/assistant";
import { currentTrack, usePlayer } from "@/lib/player";
import { useSources } from "@/lib/sources";
import { cn } from "./ui";

export interface AssistantInfo { enabled: boolean; perUserPerDay: number; userLeft?: number; totalLeft?: number }

export const useAssistantInfo = () => useApi<AssistantInfo>("assistant", { revalidateOnMount: true });

const SUGGESTIONS = [
  "Play something upbeat for the gym",
  "Make me a playlist of new reggaeton",
  "What's this song about?",
  "What's popular in Mexico right now?",
  "Set a sleep timer for 30 minutes",
];

const region = () => {
  try { return new Intl.Locale(navigator.language).maximize().region ?? "US"; } catch { return "US"; }
};

/** Plain text with line breaks, "- " bullets and **bold**; never HTML. */
function Rich({ text }: { text: string }) {
  const inline = (s: string): ReactNode[] => s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.length > 4 && part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part));
  return (
    <div className="space-y-1.5 break-words">
      {text.split("\n").map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1" />;
        const bullet = /^\s*[-•*]\s+/.exec(line);
        return bullet
          ? <p key={i} className="flex gap-2"><span aria-hidden className="text-muted">•</span><span className="min-w-0">{inline(line.slice(bullet[0].length))}</span></p>
          : <p key={i}>{inline(line)}</p>;
      })}
    </div>
  );
}

function Bubble({ m }: { m: ChatMessage }) {
  if (m.role === "user") {
    return <div className="ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-accent px-3.5 py-2 text-sm text-accent-fg">{m.text}</div>;
  }
  return (
    <div className="max-w-[92%] space-y-2 text-sm">
      {m.steps.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="What the assistant did">
          {m.steps.map((s, i) => (
            <li key={i} className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] text-muted">
              {m.pending && i === m.steps.length - 1 ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}{s}
            </li>
          ))}
        </ul>
      )}
      {m.text ? <Rich text={m.text} /> : m.pending && !m.steps.length ? <p className="flex items-center gap-2 text-muted"><Loader2 className="size-3.5 animate-spin" />Thinking…</p> : null}
      {m.error && <p className="rounded-xl bg-danger/10 px-3 py-2 text-xs text-danger">{m.error}</p>}
    </div>
  );
}

export function AssistantChat({ variant = "page" }: { variant?: "page" | "panel" }) {
  const { messages, busy, remaining, send, stop, clear } = useAssistant();
  const info = useAssistantInfo();
  const src = useSources();
  const router = useRouter();
  const path = usePathname();
  const track = usePlayer(currentTrack);
  const [text, setText] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const left = remaining ?? info.data?.userLeft ?? null;

  // Keep the newest message in view (the list scrolls itself in the panel, the page scrolls #main).
  const last = messages.at(-1);
  useEffect(() => {
    const box = variant === "panel" ? list.current : document.getElementById("main");
    box?.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [last?.text, last?.steps.length, messages.length, variant]);

  const submit = (value = text) => {
    if (!value.trim() || busy || left === 0) return;
    void send(value, { nowPlaying: assistantNowPlaying(track), page: path, region: region(), audius: src.audius }, (href) => router.push(href));
    setText("");
    input.current?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
  };

  return (
    <div className={cn("flex flex-col", variant === "panel" ? "h-full min-h-0" : "min-h-[50vh]")}>
      <div ref={list} className={cn("flex-1 space-y-4", variant === "panel" && "min-h-0 overflow-y-auto pr-1")} aria-live="polite">
        {!messages.length ? (
          <div className="space-y-4 py-2">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-2xl bg-gradient-to-br from-accent to-accent-2"><Sparkles className="size-5 text-accent-fg" /></span>
              <div>
                <p className="font-semibold">What do you feel like hearing?</p>
                <p className="text-xs text-muted">I can find and play music, make playlists, control the player and explain songs.</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" disabled={busy || left === 0} onClick={() => submit(s)} className="rounded-full bg-white/[0.06] px-3 py-1.5 text-left text-xs transition hover:bg-white/[0.12] disabled:opacity-50">{s}</button>
              ))}
            </div>
          </div>
        ) : messages.map((m) => <Bubble key={m.id} m={m} />)}
      </div>

      <div className={cn("space-y-2 pt-3", variant === "page" && "sticky bottom-0 -mx-1 bg-surface/90 px-1 pb-3 backdrop-blur")}>
        <div className="flex items-end gap-2 rounded-2xl bg-white/[0.06] p-1.5 ring-1 ring-line focus-within:ring-accent">
          <textarea
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            rows={1}
            maxLength={4000}
            placeholder={left === 0 ? "No messages left today" : "Ask for music, a playlist, anything…"}
            aria-label="Message the assistant"
            disabled={left === 0}
            className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none placeholder:text-muted [field-sizing:content]"
          />
          {busy ? (
            <button type="button" aria-label="Stop" title="Stop" onClick={stop} className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-fg transition hover:bg-white/20 active:scale-90"><Square className="size-3.5 fill-current" /></button>
          ) : (
            <button type="button" aria-label="Send" title="Send" disabled={!text.trim() || left === 0} onClick={() => submit()} className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-accent-fg transition hover:brightness-110 active:scale-90 disabled:opacity-40"><ArrowUp className="size-4" /></button>
          )}
        </div>
        <div className="flex items-start justify-between gap-3 px-1 text-[11px] leading-relaxed text-muted">
          <p>
            Answers come from Claude (Anthropic). Your messages, a summary of what you play and the song playing are sent to answer you; OpenFy doesn&apos;t keep the chat, and local files stay private.
            {left !== null && ` ${left} message${left === 1 ? "" : "s"} left today.`}
          </p>
          {messages.length > 0 && <button type="button" onClick={clear} className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 hover:bg-white/10 hover:text-fg"><RotateCcw className="size-3" />New chat</button>}
        </div>
      </div>
    </div>
  );
}

/** Shown where the assistant would be when the server hasn't turned it on. */
export function AssistantUnavailable({ admin }: { admin: boolean }) {
  return (
    <div className="space-y-2 rounded-2xl bg-white/[0.04] p-4 text-sm text-muted">
      <p className="font-semibold text-fg">The assistant isn&apos;t available on this server</p>
      <p>{admin ? <>To turn it on, set an Anthropic API key as the <code className="rounded bg-white/10 px-1">ANTHROPIC_API_KEY</code> secret (see <Link href="https://github.com/VIcStyless/OpenFy/blob/main/docs/ENVIRONMENT.md" className="text-accent hover:underline">ENVIRONMENT.md</Link>). Usage is capped per listener and per day.</> : "The people running this OpenFy server haven't turned it on."}</p>
    </div>
  );
}
