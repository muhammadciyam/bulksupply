// Bulk Supply service worker: keeps images and build files on the device so
// repeat visits load instantly. Pages and API data are never cached here (the
// product catalogue is synced by the page itself), so prices and stock stay live.

const VERSION = "v1";
const IMAGE_CACHE = `bs-images-${VERSION}`;
const STATIC_CACHE = `bs-static-${VERSION}`;
const MAX_IMAGES = 400;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = [IMAGE_CACHE, STATIC_CACHE];
      for (const key of await caches.keys()) {
        if (key.startsWith("bs-") && !keep.includes(key)) await caches.delete(key);
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Hashed build files never change: serve from the device, fetch only once.
  if (url.origin === self.location.origin && url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Product and banner images (optimised by Next or straight from storage):
  // show the saved copy immediately and refresh it in the background.
  const isNextImage = url.origin === self.location.origin && url.pathname === "/_next/image";
  const isStorageImage = url.hostname.endsWith(".supabase.co") && url.pathname.startsWith("/storage/v1/object/public/");
  if (request.destination === "image" && (isNextImage || isStorageImage || url.pathname.startsWith("/banners/"))) {
    event.respondWith(staleWhileRevalidate(event, request));
  }
});

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(IMAGE_CACHE);
  const hit = await cache.match(request);
  const network = fetch(request)
    .then(async (res) => {
      // Skip opaque cross-origin responses: browsers count each as several MB of quota.
      if (res.ok) {
        await cache.put(request, res.clone());
        await trim(cache, MAX_IMAGES);
      }
      return res;
    })
    .catch(() => hit || Response.error());
  if (hit) {
    event.waitUntil(network);
    return hit;
  }
  return network;
}

async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}
