/*
 * StudioDesk service worker. Kept deliberately small: it makes the app installable and shows
 * an offline page when a page can't load. Data is never cached (every screen is live data).
 * Bump VERSION when offline.html changes.
 */
const VERSION = 'v1'
const CACHE = `studiodesk-${VERSION}`
const OFFLINE_URL = '/offline.html'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([OFFLINE_URL, '/brand/icon-192.png'])))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('studiodesk-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.mode !== 'navigate' || request.method !== 'GET') return
  event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)))
})
