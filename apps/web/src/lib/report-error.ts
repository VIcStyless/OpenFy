"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Sends a browser error to the server's error log (admins see it under Error logs). At most a few
// reports per page load, each distinct message once; nothing personal is sent.
let sent = 0;
const seen = new Set<string>();

export function reportClientError(e: unknown, kind: "boundary" | "error" | "rejection", digest?: string) {
  if (typeof window === "undefined" || sent >= 5) return;
  const err = e instanceof Error ? e : new Error(typeof e === "string" ? e : "Unknown error");
  const key = `${kind}:${err.message}`;
  if (seen.has(key) || !err.message) return;
  // Third-party scripts (embedded players, extensions) report as "Script error." with no details.
  if (/^Script error\.?$/.test(err.message)) return;
  seen.add(key);
  sent += 1;
  const payload = JSON.stringify({ message: err.message.slice(0, 500), stack: (err.stack ?? "").slice(0, 4000), path: location.pathname, kind, digest });
  void fetch("/api/v1/client-errors", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, keepalive: true }).catch(() => undefined);
}
