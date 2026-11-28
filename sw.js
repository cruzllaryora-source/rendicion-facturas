// Service worker: permite abrir la app aunque la señal sea mala.
// Cambiá la versión cada vez que publiques cambios.
const VERSION = 'v5';
const ARCHIVOS = [
  './', 'index.html', 'app.js', 'config.js', 'manifest.webmanifest',
  'js/core.js', 'js/modules/facturas.js', 'js/modules/pedidos.js', 'js/modules/usuarios.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});

// Red primero (así siempre ves lo último); si no hay conexión, lo guardado.
// Los datos de Supabase nunca se guardan acá: siempre van directo a la base.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.hostname.endsWith('supabase.co') || url.protocol !== 'https:' && url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok || res.type === 'opaque') {
          const copia = res.clone();
          caches.open(VERSION).then(c => c.put(e.request, copia));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : undefined)))
  );
});
