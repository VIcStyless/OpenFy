// SPDX-License-Identifier: AGPL-3.0-only
// Which world-catalog sources a request uses. YouTube Music is the main source; Audius
// (independent artists) is optional — off by default (AUDIUS=optional), switched on per listener
// in Settings. Without a YouTube key Audius is the only source, so it stays on.
import "server-only";
import type { NextRequest } from "next/server";
import { env } from "../env";

/** Whether Audius is included: the client's `audius=1|0`, else the server's default. */
export function audiusOn(param: string | null | undefined): boolean {
  if (env.audiusMode === "off") return false;
  if (!env.youtubeApiKey) return true;
  if (param === "1") return true;
  if (param === "0") return false;
  return env.audiusMode === "on";
}

export const audiusFrom = (req: NextRequest) => audiusOn(req.nextUrl.searchParams.get("audius"));

/** A listener's saved choice (true / false / null = default) under the server's rules. */
export const audiusForSetting = (pref: boolean | null | undefined) => audiusOn(pref === true ? "1" : pref === false ? "0" : null);
