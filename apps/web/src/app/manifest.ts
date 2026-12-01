// SPDX-License-Identifier: AGPL-3.0-only
// Web app manifest: makes OpenFy installable (desktop and mobile) as its own app window.
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "OpenFy",
    short_name: "OpenFy",
    description: "Free, open-source music streaming: YouTube Music, independent artists and your own files in one player.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#09090D",
    theme_color: "#09090D",
    categories: ["music", "entertainment"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Search", url: "/search", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "World catalog", url: "/world", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Local files", url: "/local", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Now playing", url: "/now-playing", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
