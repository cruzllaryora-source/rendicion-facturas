// Service worker: permite abrir la app con mala señal y avisa cuando hay versión nueva.
// IMPORTANTE: cambiá VERSION cada vez que publiques cambios; así los celulares
// detectan la actualización y muestran el botón "⟳ Actualizar".
const VERSION = 'v10';
const ARCHIVOS = [
  './', 'index.html', 'app.js', 'config.js', 'manifest.webmanifest',
  'js/core.js', 'js/modules/facturas.js', 'js/modules/pedidos.js', 'js/modules/usuarios.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

// Se descarga la versión nueva completa (sin usar copias viejas del navegador)
// y queda esperando a que el usuario toque "Actualizar".
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS.map(u => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('message', e => {
  if (e.data === 'actualizar') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});

// Red primero (siempre lo último publicado); si no hay conexión, lo guardado.
// Los datos de Supabase nunca se guardan acá: siempre van directo a la base.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.hostname.endsWith('supabase.co')) return;
  const propio = url.origin === location.origin;
  if (!propio && url.protocol !== 'https:') return;
  const pedido = propio ? new Request(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }) : e.request;
  e.respondWith(
    fetch(pedido)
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
