"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Lyrics the listener imports for a local file (.lrc or plain text), kept in this browser only.
// They take priority over lyrics embedded in the file, online lookups and transcriptions.
import { isSyncedLrc } from "@openfy/shared";
import { mutate } from "swr";

const KEY = (id: string) => `ofy-lrc:${id}`;
const MAX = 200_000;

export function loadImportedLyrics(trackId: string): string | null {
  try { return localStorage.getItem(KEY(trackId)); } catch { return null; }
}

/** Saves the text and refreshes any lyrics view showing this song. */
export async function importLyricsFile(trackId: string, file: File): Promise<{ synced: boolean }> {
  if (file.size > MAX) throw new Error("That lyrics file is too large (max 200 KB).");
  const text = (await file.text()).replace(/^﻿/, "").trim();
  if (!text) throw new Error("That file is empty.");
  try { localStorage.setItem(KEY(trackId), text); } catch { throw new Error("This browser's storage is full."); }
  await refresh(trackId);
  return { synced: isSyncedLrc(text) };
}

export async function removeImportedLyrics(trackId: string) {
  try { localStorage.removeItem(KEY(trackId)); } catch { /* storage unavailable */ }
  await refresh(trackId);
}

const refresh = (trackId: string) => mutate((k) => Array.isArray(k) && k[0] === "lyrics" && k[1] === "local" && k[2] === trackId);
