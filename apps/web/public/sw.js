// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy service worker: lets the installed app open offline.
// • Build assets (/_next/static, hashed), icons and generated/uploaded cover art: cache first.
// • Pages: network first; the last copy of each visited page is kept for offline use. Pages
//   contain no personal data (everything personal is loaded from the API at runtime).
// • API calls and audio streams are never cached: always live, never stored on the device.
// Local files already live in IndexedDB, so they keep playing offline.
const VERSION = "v1";
const STATIC = `openfy-static-${VERSION}`;
const PAGES = `openfy-pages-${VERSION}`;
const OFFLINE_URL = "/offline";

async function trim(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(PAGES).then((c) => c.add(new Request(OFFLINE_URL, { cache: "reload" }))));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith("openfy-") && !key.endsWith(`-${VERSION}`)) await caches.delete(key);
    await self.clients.claim();
  })());
});

const isStatic = (url) =>
  url.pathname.startsWith("/_next/static/") ||
  /^\/(icon[\w-]*|apple-icon)\.(png|svg)$/.test(url.pathname) ||
  url.pathname.startsWith("/api/v1/art/") ||
  url.pathname.startsWith("/api/v1/media/covers/");

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isStatic(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.type === "basic") {
        await cache.put(req, res.clone());
        void trim(STATIC, 400);
      }
      return res;
    })());
    return;
  }

  if (req.mode !== "navigate" || url.pathname.startsWith("/api/")) return;
  event.respondWith((async () => {
    const cache = await caches.open(PAGES);
    try {
      const res = await fetch(req);
      if (res.ok && !res.redirected && res.type === "basic") {
        await cache.put(req, res.clone());
        void trim(PAGES, 40);
      }
      return res;
    } catch {
      return (await cache.match(req, { ignoreSearch: true })) ?? (await cache.match(OFFLINE_URL)) ?? Response.error();
    }
  })());
});
