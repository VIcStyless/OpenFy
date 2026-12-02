"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// The music assistant (optional; see services/assistant.ts).

import Link from "next/link";
import { AssistantChat, AssistantUnavailable, useAssistantInfo } from "@/components/assistant";
import { Empty, PageHeader, Skeleton } from "@/components/ui";
import { useMe } from "@/lib/session";

export default function AssistantPage() {
  const { me, loading } = useMe();
  const info = useAssistantInfo();
  return (
    <div className="mx-auto max-w-3xl space-y-6 pt-2">
      <PageHeader eyebrow="AI" title="Assistant">Find and play music, make playlists, control the player or ask about a song, in your own words.</PageHeader>
      {!info.data || loading ? <Skeleton className="h-64" />
        : !info.data.enabled ? <AssistantUnavailable admin={!!me?.permissions.includes("admin:access")} />
        : !me ? <Empty title="Sign in to use the assistant"><Link href="/login?next=/assistant" className="text-accent hover:underline">Sign in</Link> or create a free account.</Empty>
        : <AssistantChat variant="page" />}
    </div>
  );
}
