const CACHE_PREFIX = "focus-hub-static-";
const CACHE = `${CACHE_PREFIX}v4`;
const PRECACHE = ["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/apple-touch-icon.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

function isPublicStaticAsset(request) {
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  if (request.mode === "navigate" || request.destination === "document") return false;
  if (request.headers.has("range")) return false;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return false;
  // Next owns bundle caching. Development URLs can stay unchanged after edits,
  // so caching them here mixes new HTML with old CSS/JS across app versions.
  if (url.pathname.startsWith("/_next/")) return false;
  return url.pathname.startsWith("/assets/")
    || url.pathname.startsWith("/icons/")
    || url.pathname === "/manifest.webmanifest"
    || url.pathname === "/apple-touch-icon.png";
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || !isPublicStaticAsset(event.request)) return;
  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => {
    if (!response.ok || response.type !== "basic") return response;
    const copy = response.clone();
    event.waitUntil(caches.open(CACHE).then((cache) => cache.put(event.request, copy)));
    return response;
  })));
});

// Reminders sent by supabase/functions/reminders.
self.addEventListener("push", (event) => {
  let message = {};
  try { message = event.data ? event.data.json() : {}; } catch { /* Shown with the plain title below. */ }
  event.waitUntil(self.registration.showNotification(message.title || "Focus Hub", {
    body: message.body || "",
    tag: message.tag,
    icon: "/icons/icon-192.png",
    data: { url: message.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window" });
    if (!open) { await self.clients.openWindow(url); return; }
    await open.focus();
    await open.navigate(url).catch(() => undefined);
  })());
});
