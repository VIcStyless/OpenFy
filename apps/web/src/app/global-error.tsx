"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Last-resort error screen (when even the app's layout fails). Plain markup: nothing it depends on
// may be the thing that broke.
import { useEffect } from "react";
import { reportClientError } from "@/lib/report-error";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportClientError(error, "boundary", error.digest); }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#07070a", color: "#f5f5f7", fontFamily: "system-ui, sans-serif", textAlign: "center" }}>
        <div style={{ maxWidth: 420, padding: 24 }}>
          <h1 style={{ fontSize: 24, margin: "0 0 8px" }}>OpenFy hit a wrong note</h1>
          <p style={{ color: "#8f8f9c", margin: "0 0 20px" }}>Something went wrong while loading the app.</p>
          <button onClick={reset} style={{ height: 40, padding: "0 20px", borderRadius: 999, border: 0, background: "#f5f5f7", color: "#07070a", fontWeight: 600, cursor: "pointer" }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
