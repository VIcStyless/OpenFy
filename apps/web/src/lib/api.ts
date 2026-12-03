// SPDX-License-Identifier: AGPL-3.0-only
// Client-side API helpers. The web app consumes the same public /api/v1 the community uses.
"use client";

import useSWR, { type SWRConfiguration } from "swr";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

const UNREADABLE = "The server's answer didn't come through. Try again.";

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const res = await fetch(path.startsWith("/") ? path : `/api/v1/${path}`, {
    method: init.method ?? (init.body || init.form ? "POST" : "GET"),
    headers: init.body ? { "Content-Type": "application/json" } : undefined,
    body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
    credentials: "same-origin",
  });
  if (res.status === 204) return undefined as T;
  // A successful response whose body can't be read as JSON (cut off by the network, or an HTML page
  // from a proxy) is an error, not an empty object: pages would otherwise render data that isn't there.
  const text = await res.text().catch(() => null);
  let data: unknown = {};
  if (text) {
    try { data = JSON.parse(text); } catch { if (res.ok) throw new ApiError(res.status, UNREADABLE, "unreadable_response"); }
  } else if (text === null && res.ok) throw new ApiError(res.status, UNREADABLE, "unreadable_response");
  if (!res.ok) {
    const err = (data as { error?: { message?: string; code?: string } }).error;
    throw new ApiError(res.status, err?.message ?? `Request failed (${res.status})`, err?.code);
  }
  return data as T;
}

const fetcher = (url: string) => api(url);

export function useApi<T>(path: string | null, config?: SWRConfiguration<T>) {
  return useSWR<T>(path ? (path.startsWith("/") ? path : `/api/v1/${path}`) : null, fetcher as (u: string) => Promise<T>, {
    revalidateOnFocus: false,
    keepPreviousData: true,
    ...config,
  });
}

export const tzOffset = () => new Date().getTimezoneOffset();
