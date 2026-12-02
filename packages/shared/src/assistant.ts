// SPDX-License-Identifier: AGPL-3.0-only
// The music assistant's wire format: the browser sends the visible conversation (OpenFy doesn't
// store it) plus what's playing; the server streams back newline-delimited JSON events.
import { z } from "zod";
import type { WorldTrackDTO } from "./world";

/** Something the assistant asks the browser to do (the listener sees it happen). */
export type AssistantAction =
  | { type: "play"; mode: "now" | "next" | "queue"; label: string; tracks: WorldTrackDTO[] }
  | { type: "player"; action: "pause" | "resume" | "next" | "previous" | "shuffle_on" | "shuffle_off" | "sleep_timer" | "cancel_sleep_timer"; minutes?: number }
  | { type: "navigate"; href: string };

export type AssistantEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; name: string; label: string }
  | { type: "action"; action: AssistantAction }
  /** Notes the browser keeps with the reply and sends back next time (e.g. ids of songs it found). */
  | { type: "memory"; text: string }
  | { type: "done"; remaining: number }
  | { type: "error"; code: string; message: string };

export const ASSISTANT_PAGES = ["home", "search", "world", "library", "playlists", "settings", "now-playing", "ai", "stats", "local", "community", "radio", "genre", "youtube-artist"] as const;

export const assistantRequestSchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(6000) })).min(1).max(24),
  context: z.object({
    nowPlaying: z.object({
      source: z.enum(["youtube", "audius", "catalog", "local", "soundcloud"]),
      id: z.string().max(200),
      title: z.string().max(300),
      artist: z.string().max(300),
      durationMs: z.number().int().min(0).max(86_400_000),
    }).nullable().optional(),
    page: z.string().max(200).optional(),
    region: z.string().regex(/^[A-Z]{2}$/).optional(),
    audius: z.boolean().optional(),
  }).default({}),
});
export type AssistantRequest = z.infer<typeof assistantRequestSchema>;
