// ================================================================
//  PediDosis — Service Worker v30
//  Estrategia: Cache-First con actualización en background
//  Funciona 100% offline después de la primera carga
//  Centro de Salud Champollap · MSPAS Guatemala
// ================================================================

const CACHE_NAME   = 'pedidosis-v30';
const CACHE_STATIC = 'pedidosis-static-v30';

// Archivos que se cachean en la instalación (shell de la app)
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-48x48.png',
  './icons/icon-72x72.png',
  './icons/icon-96x96.png',
  './icons/icon-128x128.png',
  './icons/icon-144x144.png',
  './icons/icon-152x152.png',
  './icons/icon-192x192.png',
  './icons/icon-384x384.png',
  './icons/icon-512x512.png',
  './icons/apple-touch-icon.png',
];

// ── INSTALL: pre-cachear el shell de la app ───────────────────────
self.addEventListener('install', event => {
  console.log('[SW] Install — cache:', CACHE_NAME);
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())   // activar inmediatamente sin esperar
      .catch(err => console.warn('[SW] Pre-cache failed (some files may be missing):', err))
  );
});

// ── ACTIVATE: limpiar cachés viejas ───────────────────────────────
self.addEventListener('activate', event => {
  console.log('[SW] Activate — clearing old caches');
  event.waitUntil(
    caches.keys().then(cacheNames =>
      Promise.all(
        cacheNames
          .filter(name => name !== CACHE_NAME && name !== CACHE_STATIC)
          .map(name => {
            console.log('[SW] Deleting old cache:', name);
            return caches.delete(name);
          })
      )
    ).then(() => self.clients.claim())  // tomar control de todas las tabs abiertas
  );
});

// ── FETCH: Cache-First con network fallback ───────────────────────
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Solo interceptar requests del mismo origen o de Google Fonts
  const isSameOrigin = url.origin === self.location.origin;
  const isGoogleFonts = url.hostname === 'fonts.googleapis.com' ||
                        url.hostname === 'fonts.gstatic.com';

  if (!isSameOrigin && !isGoogleFonts) return;

  // Estrategia según tipo de recurso
  if (isGoogleFonts) {
    // Fuentes: Cache-first con fetch de red como fallback
    event.respondWith(cacheFirstWithNetworkFallback(request, CACHE_STATIC));
  } else if (request.mode === 'navigate' || request.destination === 'document') {
    // Navegación: Network-first, fallback a caché
    event.respondWith(networkFirstWithCacheFallback(request, CACHE_NAME));
  } else {
    // Todos los demás recursos: Cache-first
    event.respondWith(cacheFirstWithNetworkFallback(request, CACHE_NAME));
  }
});

// ── ESTRATEGIA: Cache-First con Network Fallback ──────────────────
async function cacheFirstWithNetworkFallback(request, cacheName) {
  const cache  = await caches.open(cacheName);
  const cached = await cache.match(request);

  if (cached) {
    // Devolver desde caché y actualizar en background
    updateCacheInBackground(request, cache);
    return cached;
  }

  // No está en caché: ir a la red
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    // Sin red y sin caché: devolver respuesta de error amigable
    return offlineFallback(request);
  }
}

// ── ESTRATEGIA: Network-First con Cache Fallback ──────────────────
async function networkFirstWithCacheFallback(request, cacheName) {
  const cache = await caches.open(cacheName);

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    // Sin red: usar caché
    const cached = await cache.match(request);
    if (cached) return cached;

    // Sin caché tampoco: app shell
    const shell = await cache.match('./index.html');
    if (shell) return shell;

    return offlineFallback(request);
  }
}

// ── ACTUALIZAR CACHÉ EN BACKGROUND ───────────────────────────────
function updateCacheInBackground(request, cache) {
  fetch(request)
    .then(response => {
      if (response && response.ok) {
        cache.put(request, response.clone());
      }
    })
    .catch(() => {}); // silenciar errores de red en background
}

// ── RESPUESTA OFFLINE FALLBACK ─────────────────────────────────────
function offlineFallback(request) {
  if (request.destination === 'image') {
    // Imagen de fallback inline
    return new Response(
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">' +
      '<rect width="64" height="64" rx="8" fill="#0d1117"/>' +
      '<text x="32" y="40" text-anchor="middle" font-size="28" fill="#58a6ff" font-family="Arial">P</text>' +
      '</svg>',
      { headers: { 'Content-Type': 'image/svg+xml' } }
    );
  }
  return new Response(
    '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>PediDosis — Sin conexión</title>' +
    '<style>body{background:#0d1117;color:#e6edf3;font-family:Arial,sans-serif;' +
    'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
    'min-height:100vh;margin:0;text-align:center;padding:20px}' +
    'h1{font-size:1.5rem;margin-bottom:.5rem;color:#58a6ff}' +
    'p{color:#8b949e;line-height:1.6}' +
    '.btn{margin-top:1.5rem;padding:.7rem 1.4rem;background:#1f6feb;color:#fff;' +
    'border:none;border-radius:8px;font-size:1rem;cursor:pointer;text-decoration:none;display:inline-block}' +
    '</style></head><body>' +
    '<div style="font-size:3rem;margin-bottom:1rem">📱</div>' +
    '<h1>PediDosis</h1>' +
    '<p>Sin conexión a internet.<br>Abrí la app una vez con WiFi para habilitar el modo offline completo.</p>' +
    '<a href="/" class="btn">Reintentar</a>' +
    '</body></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

// ── MENSAJE DESDE LA APP: forzar actualización ────────────────────
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports[0].postMessage({ version: CACHE_NAME });
  }
});
