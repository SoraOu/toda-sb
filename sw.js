/* Offline copy of the website itself (pages, styles, scripts, logo). No franchise records are kept here:
   those are in IndexedDB, see js/offline.js.
   Registered by js/auth.js as sw.js?v=N, so raising VER there also renews this copy.
   Online, everything still comes from the server; the saved copy is used only when the server cannot be reached. */
"use strict";
const V = new URL(self.location.href).searchParams.get("v") || "0", CACHE = "mtpfms-" + V;
const JS = "?v=" + V;
const LIB = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js";   // same address as in the .html pages
const FILES = [
  "index.html", "login.html", "dashboard.html", "holders.html", "toda.html", "poda.html", "all-franchise.html", "expiration.html",
  "renewal.html", "reports.html", "data-quality.html", "directory.html", "activity.html", "pre-registration.html", "payments.html",
  "violations.html", "associations.html", "report-builder.html", "users.html", "holder.html", "permit.html",
  "css/themes.css", "css/app.css", "css/redesign.css", "css/ui.css", "css/permit.css?v=11",
  "js/auth.js", "js/supabase-config.js", "js/permit.js",
  "js/offline.js" + JS, "js/db.js" + JS, "js/features.js" + JS, "js/pages.js" + JS, "js/app.js" + JS,
  "assets/logo.png", "assets/overlay.jpg", LIB
];
const OUTSIDE = ["cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(n => n.startsWith("mtpfms-") && n !== CACHE).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

function keep(key, res) {   // a failed save (full disk) must never break the page
  const copy = res.clone();
  return caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {});
}
// libraries and fonts have fixed addresses: the saved copy is as good as a new one
async function outside(req) {
  const hit = await caches.match(req.url);
  if (hit) return hit;
  const res = await fetch(req.url, { mode: "cors", credentials: "omit" });
  if (res.ok) await keep(req.url, res);
  return res;
}
// Wi-Fi without internet can take many seconds to fail, once per file. So a file that takes over 4 seconds comes from
// the saved copy, and after one failure the saved copy is used right away for the next 15 seconds.
let downUntil = 0;
const slow = () => new Promise((ok, no) => setTimeout(() => no(new Error("no answer")), 4000));
async function own(e, req, url) {
  const page = req.mode === "navigate", key = page ? url.origin + url.pathname : req.url;   // holder.html?id=5 is saved as holder.html
  const saved = async () => await caches.match(key) || (page && url.pathname.endsWith("/") && await caches.match(new URL("index.html", self.registration.scope).href));
  const hit = await saved();
  if (hit && Date.now() < downUntil) return hit;
  try {
    const res = await (hit ? Promise.race([fetch(req), slow()]) : fetch(req));
    downUntil = 0;
    if (res.ok && res.status === 200 && !res.redirected) e.waitUntil(keep(key, res));
    return res;
  } catch (err) {
    downUntil = Date.now() + 15000;
    if (hit) return hit;
    throw err;
  }
}
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  if (OUTSIDE.includes(url.hostname)) e.respondWith(outside(req));
  else if (url.origin === self.location.origin) e.respondWith(own(e, req, url));
  // everything else (Supabase: records, sign-in, photos) goes straight to the network and is never saved here
});
