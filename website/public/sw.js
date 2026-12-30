// sw.js - keeps Khaansi Ginti working with no internet (23 Dec 2026).
// One simple screen 30 Dec 2026: any change in this file makes the browser save both pages again.
// The big screen page /stage is gone; /more has the other tools.
// The first visit saves the pages and the AI ear (about 26 MB) in the browser. Later visits work offline.
// Sound is never stored here: only the app's own files.
const CACHE = "kg-v1";
const FIRST = ["/", "/more", "/vpps-logo.png", "/ai/yamnet.tflite", "/ai/audio_wasm_internal.js", "/ai/audio_wasm_internal.wasm"];
// Each page also needs its own program files. Their names are written in the page, and some in those files,
// so we read the names there and save them too. Then BOTH pages open with no internet after ONE visit.
const names = text => [...new Set(text.match(/static\/[\w./~-]+\.(js|css)/g) || [])].map(n => "/_next/" + n);
async function saveAll() {
  const c = await caches.open(CACHE);
  const save = async f => { const old = await c.match(f); if (old) return old.text(); const r = await fetch(f); if (r.ok) await c.put(f, r.clone()); return r.ok ? r.text() : ""; };
  await c.delete("/stage");
  for (const page of ["/", "/more"]) {
    await c.add(page);                                     // internet lost here? The browser tries again at the next visit
    for (const f of names(await (await c.match(page)).text())) for (const more of names(await save(f))) await save(more);
  }
  for (const f of FIRST) if (!(await c.match(f))) await c.add(f).catch(() => {});   // a lost AI ear file is saved at the next visit
}
self.addEventListener("install", e => { e.waitUntil(saveAll()); self.skipWaiting(); });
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
