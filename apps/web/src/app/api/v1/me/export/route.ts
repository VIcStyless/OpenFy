// SPDX-License-Identifier: AGPL-3.0-only
// Data portability: everything OpenFy stores about the user, as JSON.
import { prisma } from "@openfy/database";
import { NextResponse } from "next/server";
import { route } from "@/server/http";

export const GET = route({ auth: "required", sessionOnly: true, limit: { name: "export", max: 5, windowSec: 3600 } }, async ({ user }) => {
  const data = await prisma.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      email: true, username: true, displayName: true, bio: true, createdAt: true, plan: true, settings: true, isPublic: true, showActivity: true,
      playlists: { select: { title: true, description: true, isPublic: true, createdAt: true, smartRules: true, tracks: { select: { addedAt: true, track: { select: { title: true, artist: { select: { name: true } } } }, worldTrack: { select: { provider: true, title: true, artist: true, url: true } } } } } },
      likedTracks: { select: { createdAt: true, track: { select: { title: true, artist: { select: { name: true } } } } } },
      plays: { select: { playedAt: true, msPlayed: true, completed: true, source: true, track: { select: { title: true, artist: { select: { name: true } } } } }, orderBy: { playedAt: "desc" } },
      following: { select: { following: { select: { username: true } } } },
      followArtists: { select: { artist: { select: { name: true } } } },
      externalTracks: { select: { provider: true, url: true, title: true, author: true, createdAt: true } },
      worldPlays: { select: { playedAt: true, msPlayed: true, completed: true, source: true, worldTrack: { select: { provider: true, title: true, artist: true, url: true } } }, orderBy: { playedAt: "desc" } },
      worldFollows: { select: { provider: true, artistId: true, name: true, createdAt: true } },
    },
  });
  return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="openfy-${user.username}-export.json"` },
  });
});
