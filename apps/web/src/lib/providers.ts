"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// What each music source can do on this server (GET /api/v1/providers): the shared registry's
// capabilities and rules plus this server's configuration and the listener's connections.
import type { ProviderInfo, SourceId } from "@openfy/shared";
import { useEffect } from "react";
import { useApi } from "./api";
import { setSoundCloudSearch } from "./player";

export type ProviderStatus = ProviderInfo & { available: boolean; configured: boolean; note: string | null };

export interface ProvidersResponse {
  providers: ProviderStatus[];
  soundcloud: { search: boolean; connect: boolean; connected: boolean };
}

export function useProviders() {
  const { data, mutate, error } = useApi<ProvidersResponse>("providers", { revalidateOnFocus: false });
  const sc = data?.soundcloud;
  useEffect(() => { setSoundCloudSearch(!!sc?.search); }, [sc?.search]);
  const byId = Object.fromEntries((data?.providers ?? []).map((p) => [p.id, p])) as Partial<Record<SourceId, ProviderStatus>>;
  return { ready: !!data || !!error, providers: data?.providers ?? [], byId, soundcloud: sc ?? { search: false, connect: false, connected: false }, mutate };
}

/** SoundCloud's own search page, for servers without API credentials (opens in a new tab). */
export const soundCloudSearchUrl = (q: string) => `https://soundcloud.com/search${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`;
