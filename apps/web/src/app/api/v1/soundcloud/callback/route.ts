// SPDX-License-Identifier: AGPL-3.0-only
// Where SoundCloud sends the listener back: checks the state, exchanges the code (with the PKCE
// verifier) and stores the sealed tokens, then returns to the SoundCloud page.
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { env } from "@/server/env";
import { ApiError, route } from "@/server/http";
import { finishConnect, OAUTH_COOKIE } from "@/server/services/soundcloud";

const back = (req: NextRequest, result: string) => {
  const res = NextResponse.redirect(new URL(`/soundcloud?connect=${encodeURIComponent(result)}`, env.appUrl || req.nextUrl.origin), 303);
  res.cookies.set(OAUTH_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: env.appUrl.startsWith("https://"), path: "/api/v1/soundcloud", maxAge: 0 });
  return res;
};

export const GET = route({ auth: "optional", sessionOnly: true }, async ({ req, user }) => {
  if (!user) return NextResponse.redirect(new URL("/login?next=/soundcloud", env.appUrl || req.nextUrl.origin), 303);
  const p = req.nextUrl.searchParams;
  try {
    await finishConnect(user.id, { code: p.get("code"), state: p.get("state"), error: p.get("error") }, req.cookies.get(OAUTH_COOKIE)?.value);
    return back(req, "ok");
  } catch (e) {
    return back(req, e instanceof ApiError ? e.message : "SoundCloud couldn't connect your account.");
  }
});
