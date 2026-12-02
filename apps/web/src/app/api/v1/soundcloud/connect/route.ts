// SPDX-License-Identifier: AGPL-3.0-only
// Starts "Connect SoundCloud": OAuth 2.1 authorization code with PKCE. The verifier and state are
// sealed in a short-lived, HTTP-only cookie scoped to the SoundCloud endpoints.
import { NextResponse } from "next/server";
import { env } from "@/server/env";
import { route } from "@/server/http";
import { beginConnect, OAUTH_COOKIE } from "@/server/services/soundcloud";

export const GET = route({ auth: "optional", sessionOnly: true, limit: { name: "soundcloud-connect", max: 20, windowSec: 3600 } }, async ({ req, user }) => {
  if (!user) return NextResponse.redirect(new URL("/login?next=/soundcloud", env.appUrl || req.nextUrl.origin), 303);
  const { url, cookie } = beginConnect(user.id);
  const res = NextResponse.redirect(url, 303);
  res.cookies.set(OAUTH_COOKIE, cookie, { httpOnly: true, sameSite: "lax", secure: env.appUrl.startsWith("https://"), path: "/api/v1/soundcloud", maxAge: 600 });
  return res;
});
