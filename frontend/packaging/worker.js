// VERSION and FILES are generated from the exact Expo export. No runtime caching.
const prefix = "doable-public-v1-";
const name = prefix + VERSION;
const routes = new Set(["/", "/home", "/today", "/plan", "/goals", "/habits", "/habits/new",
  "/insights", "/more", "/archive", "/reviews", "/settings", "/settings/passphrase",
  "/settings/sync", "/settings/sync/conflicts", "/settings/backup", "/settings/update",
  "/settings/preferences", "/setup/offline", "/setup/readiness", "/setup/cycle", "/reauthenticate",
  "/restore", "/privacy", "/terms", "/unlock", "/sign-in"]);
async function valid(response, key) {
  if (!response || response.status !== 200 || response.redirected || response.type !== "basic") return false;
  const bytes = await response.clone().arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, b => b.toString(16).padStart(2, "0")).join("") === FILES[key];
}
async function asset(cache, key) {
  const url = new URL(key, self.location.origin).href;
  const cached = await cache.match(url);
  if (await valid(cached, key)) return cached;
  const response = await fetch(url, { cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
  if (!(await valid(response, key))) throw Error("Incomplete shell");
  await cache.put(url, response.clone());
  return response;
}
let checking;
function prepare() {
  if (!checking) checking = (async () => {
    const cache = await caches.open(name);
    const keys = Object.keys(FILES);
    for (let i = 0; i < keys.length; i += 4)
      await Promise.all(keys.slice(i, i + 4).map(k => asset(cache, k)));
  })().finally(() => { checking = undefined; });
  return checking;
}
self.addEventListener("install", event => event.waitUntil(prepare()));
// Let the browser drain old windows. No skipWaiting and no vault writes here.
self.addEventListener("activate", event => event.waitUntil((async () => {
  await prepare();
  await self.clients.claim();
  for (const key of await caches.keys()) if (key.startsWith(prefix) && key !== name) await caches.delete(key);
})()));
self.addEventListener("message", event => {
  if (event.data !== "verify-shell" || !event.ports[0]) return;
  event.waitUntil(prepare().then(() => event.ports[0].postMessage(VERSION),
    () => event.ports[0].postMessage(null)));
});
self.addEventListener("fetch", event => {
  const r = event.request, url = new URL(r.url);
  if (r.method !== "GET" || url.origin !== self.location.origin || url.search || r.headers.has("Authorization") ||
      r.headers.has("Range")) return;
  const navigation = r.mode === "navigate" && routes.has(url.pathname);
  let key;
  try { key = navigation ? "/index.html" : decodeURI(url.pathname); } catch { return; }
  if (!Object.hasOwn(FILES, key)) return;
  event.respondWith((async () => {
    try {
      if (navigation) await prepare();
      return await asset(await caches.open(name), key);
    } catch {
      return new Response("Doable needs to repair offline files. Reconnect and reload. Keep browser data to preserve unsynced work.", {
        status: 503, headers: { "Content-Type": "text/plain;charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
      });
    }
  })());
});
