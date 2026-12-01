"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// A YouTube channel shown as an artist page.
import { use } from "react";
import { WorldArtistView } from "@/components/world-artist";

export default function YouTubeArtistPage({ params }: { params: Promise<{ channelId: string }> }) {
  const { channelId } = use(params);
  return <WorldArtistView provider="youtube" id={channelId} />;
}
