// Manicuba Service Worker: pantallas sin conexion + notificaciones push.
// La version llega en la URL de registro (/sw.js?v=<build>): cada despliegue
// instala un worker nuevo que espera a que la manicuri acepte actualizar.
const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const SHELL = `manicuba-shell-${VERSION}`;
const RSC = `manicuba-rsc-${VERSION}`;
const FILES = 'manicuba-files';
const PRECACHE = ['/manifest.json', '/icons/icon-192.png'];

const OFFLINE_HTML = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Sin conexión</title>
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;
background:#fff5f7;color:#2b1a2e;text-align:center;padding:24px}a{display:inline-block;margin-top:16px;
padding:12px 20px;border-radius:999px;background:#ec4f7a;color:#fff;text-decoration:none;font-weight:600}
p{color:#6b5870;max-width:320px}</style></head><body><div><h1>Sin conexión</h1>
<p>Esta pantalla todavía no se había guardado en el teléfono. Las que ya abriste antes siguen disponibles.</p>
<a href="javascript:history.back()">Volver</a></div></body></html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) => Promise.all(PRECACHE.map((u) => c.add(u).catch(() => undefined)))),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const keep = [SHELL, RSC, FILES];
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function cacheable(res) {
  return res && res.ok && !res.redirected && res.type === 'basic';
}

async function cacheFirst(cacheName, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function networkFirst(cacheName, request, matchOptions) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (cacheable(res)) cache.put(request, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(request, matchOptions);
    if (hit) return hit;
    throw err;
  }
}

async function staleWhileRevalidate(cacheName, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const network = fetch(request).then((res) => {
    if (cacheable(res)) cache.put(request, res.clone());
    return res;
  });
  if (hit) {
    network.catch(() => undefined);
    return hit;
  }
  return network;
}

function offlinePage() {
  return new Response(OFFLINE_HTML, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // la API va directa: sus datos los guarda la app

  // Fotos subidas: no cambian nunca.
  if (url.pathname.startsWith('/files/')) {
    event.respondWith(cacheFirst(FILES, request));
    return;
  }

  // JS/CSS con hash en el nombre: inmutables.
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(cacheFirst(SHELL, request));
    return;
  }

  // Navegacion interna de Next (payload RSC): red primero; sin senal, lo guardado.
  if (request.headers.get('RSC') === '1' || url.searchParams.has('_rsc')) {
    event.respondWith(
      networkFirst(RSC, request, { ignoreSearch: true }).catch(() => Response.error()),
    );
    return;
  }

  if (request.mode === 'navigate') {
    // Paginas publicas de la clienta: siempre lo mas reciente (estado de la cotizacion).
    const isPublic = url.pathname.startsWith('/m/') || url.pathname.startsWith('/r/');
    const strategy = isPublic
      ? networkFirst(SHELL, request)
      : staleWhileRevalidate(SHELL, request);
    event.respondWith(strategy.catch(() => offlinePage()));
    return;
  }

  if (url.pathname.startsWith('/icons/') || url.pathname === '/manifest.json') {
    event.respondWith(staleWhileRevalidate(SHELL, request));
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
  const work = [self.registration.showNotification(title, options)];
  // Globo con el numero de pendientes sobre el icono de la app.
  if (typeof payload.badge === 'number' && 'setAppBadge' in self.navigator) {
    work.push(
      (payload.badge > 0
        ? self.navigator.setAppBadge(payload.badge)
        : self.navigator.clearAppBadge()
      ).catch(() => undefined),
    );
  }
  event.waitUntil(Promise.all(work));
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
