/*
 * Snova service worker.
 * - Shows a friendly "You're offline" page when a page can't load without internet.
 * - Shows exam reminder notifications sent by the server (Web Push) and opens the
 *   right page when one is tapped.
 * Nothing else is cached, so students always see the latest dates.
 */
const CACHE = 'snova-offline-v2'
const OFFLINE_URL = '/offline.html'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, '/icons/icon-192.png']))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

// A plain page for when even the saved offline page is missing, so the browser never
// gets an empty answer (which it shows as ERR_INVALID_RESPONSE)
const FALLBACK_HTML = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Snova is unreachable</title></head>' +
  '<body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px;text-align:center;color:#111827;background:#f9fafb">' +
  '<div><h1 style="font-size:1.25rem">Can’t reach Snova right now</h1><p style="color:#4b5563">Check your internet connection, then try again.</p>' +
  '<button onclick="location.reload()" style="background:#4f46e5;color:#fff;border:0;border-radius:10px;padding:10px 20px;font-size:1rem">Try again</button></div></body></html>'

// Only page loads are handled: try the network, and fall back to the offline page
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return
  event.respondWith(
    fetch(event.request).catch(async () =>
      (await caches.match(OFFLINE_URL)) ||
      new Response(FALLBACK_HTML, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    )
  )
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'Snova'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: data.tag || undefined,
      data: { url: data.url || '/my-exams' },
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL((event.notification.data && event.notification.data.url) || '/my-exams', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url === target && 'focus' in client) return client.focus()
      }
      return self.clients.openWindow(target)
    })
  )
})
