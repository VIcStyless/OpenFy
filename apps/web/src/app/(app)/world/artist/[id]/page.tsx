"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import { use } from "react";
import { WorldArtistView } from "@/components/world-artist";

export default function WorldArtistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <WorldArtistView provider="audius" id={id} />;
}
