// Manicuba Service Worker — cache + push notifications.
const CACHE = 'manicuba-shell-v2';
const SHELL = ['/', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;

  // Imagenes subidas: cache-first.
  if (url.pathname.startsWith('/files/')) {
    event.respondWith(
      caches.open('manicuba-files').then(async (cache) => {
        const hit = await cache.match(event.request);
        if (hit) return hit;
        const res = await fetch(event.request);
        if (res.ok) cache.put(event.request, res.clone());
        return res;
      }),
    );
    return;
  }

  // Shell HTML / JS / CSS: stale-while-revalidate.
  if (
    url.origin === self.location.origin &&
    (url.pathname === '/' || url.pathname.startsWith('/_next/') || event.request.destination === 'document')
  ) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(event.request);
        const network = fetch(event.request)
          .then((res) => {
            if (res.ok) cache.put(event.request, res.clone());
            return res;
          })
          .catch(() => hit);
        return hit || network;
      }),
    );
  }
});

// --- Push notifications ----------------------------------------------------
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (err) {
    payload = { title: 'Manicuba', body: event.data ? event.data.text() : '' };
  }
  const title = payload.title || 'Manicuba';
  const options = {
    body: payload.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: payload.url || '/', eventType: payload.eventType, ...payload.data },
    tag: payload.eventType || 'manicuba',
    renotify: true,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data && event.notification.data.url ? event.notification.data.url : '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const target = new URL(url, self.location.origin).href;
      const match = wins.find((w) => w.url === target);
      if (match) return match.focus();
      const same = wins.find((w) => w.url.startsWith(self.location.origin));
      if (same) {
        same.focus();
        return same.navigate(url);
      }
      return self.clients.openWindow(url);
    }),
  );
});
