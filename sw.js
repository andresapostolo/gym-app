// Service worker: permite usar la app sin señal.
// Cuando subas cambios, aumentá VERSION para que los celulares bajen la versión nueva.
const VERSION = 'mi-gym-v10';
const CDN_CACHE = 'mi-gym-cdn-v2';
const SHELL = [
  './', 'index.html', 'manifest.json', 'css/styles.css',
  'js/config.js', 'js/app.js', 'js/router.js', 'js/store.js', 'js/seed.js', 'js/ui.js',
  'js/catalog.js', 'js/ai.js', 'js/exercise-data.js', 'js/stats.js', 'js/workout.js',
  'js/views/today.js', 'js/views/train.js', 'js/views/routines.js', 'js/views/library.js',
  'js/views/history.js', 'js/views/progress.js', 'js/views/settings.js', 'js/views/auth.js',
  'js/views/picker.js', 'js/views/tools.js', 'js/views/machine.js', 'js/views/coach.js', 'js/coach.js', 'js/deload.js', 'js/closed.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== CDN_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Supabase (datos y login): siempre por red
  if (url.hostname.endsWith('supabase.co') || url.hostname.endsWith('supabase.in')) return;

  // Archivos de la app: responde rápido desde caché y actualiza en segundo plano
  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.open(VERSION).then(async cache => {
        const cached = await cache.match(req, { ignoreSearch: true }) ||
          (req.mode === 'navigate' ? await cache.match('index.html') : undefined);
        const net = fetch(req).then(res => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        }).catch(() => cached);
        return cached || net;
      })
    );
    return;
  }

  // Imágenes de ejercicios y librerías (jsDelivr): primero caché
  if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(
      caches.open(CDN_CACHE).then(async cache => {
        const cached = await cache.match(req.url);
        if (cached) return cached;
        // Pido en modo CORS para poder ver si la respuesta es válida y no guardar errores.
        // Si jsDelivr falla, pruebo la copia de GitHub.
        const tries = [req.url];
        const m = req.url.match(/\/gh\/yuhonas\/free-exercise-db@main\/(.+)$/);
        if (m) tries.push('https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/' + m[1]);
        let last = null;
        for (const u of tries) {
          try {
            const res = await fetch(u, { mode: 'cors', credentials: 'omit' });
            if (res.ok) { cache.put(req.url, res.clone()); return res; }
            last = res;
          } catch { /* pruebo la siguiente */ }
        }
        return last || Response.error();
      })
    );
  }
});
