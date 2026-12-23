// sw.js - keeps Khaansi Ginti working with no internet (23 Dec 2026).
// The first visit saves the pages and the AI ear (about 26 MB) in the browser. Later visits work offline.
// Sound is never stored here: only the app's own files.
const CACHE = "kg-v1";
const FIRST = ["/", "/stage", "/vpps-logo.png", "/ai/yamnet.tflite", "/ai/audio_wasm_internal.js", "/ai/audio_wasm_internal.wasm"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FIRST)).catch(() => {})); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  const keep = r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; };
  if (u.pathname.startsWith("/ai/") || u.pathname.startsWith("/_next/static/"))      // never change: saved copy first
    e.respondWith(caches.match(e.request).then(h => h || fetch(e.request).then(keep)));
  else                                                                                  // pages: newest first, saved copy if offline
    e.respondWith(fetch(e.request).then(keep).catch(() => caches.match(e.request).then(h => h || caches.match("/"))));
});
