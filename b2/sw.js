/* B2 Startklar – Offline-Speicher. Bei jeder App-Änderung VERSION erhöhen. */
const VERSION = 'b2-test2';
const SHELL = ['./', './index.html', './manifest.webmanifest', './lang/ml.json', './lang/ta.json', './lang/te.json', './lang/kn.json', './lang/ur.json', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-512-maskable.png', './icons/apple-touch-icon.png',
  './fonts/figtree-latin-400-normal.woff2','./fonts/figtree-latin-600-normal.woff2','./fonts/figtree-latin-800-normal.woff2','./fonts/noto-naskh-arabic-arabic-400-normal.woff2','./fonts/noto-naskh-arabic-arabic-600-normal.woff2','./fonts/noto-naskh-arabic-arabic-700-normal.woff2','./fonts/noto-sans-devanagari-devanagari-400-normal.woff2','./fonts/noto-sans-devanagari-devanagari-600-normal.woff2','./fonts/noto-sans-devanagari-devanagari-800-normal.woff2','./fonts/noto-sans-kannada-kannada-400-normal.woff2','./fonts/noto-sans-kannada-kannada-600-normal.woff2','./fonts/noto-sans-kannada-kannada-800-normal.woff2','./fonts/noto-sans-malayalam-malayalam-400-normal.woff2','./fonts/noto-sans-malayalam-malayalam-600-normal.woff2','./fonts/noto-sans-malayalam-malayalam-800-normal.woff2','./fonts/noto-sans-tamil-tamil-400-normal.woff2','./fonts/noto-sans-tamil-tamil-600-normal.woff2','./fonts/noto-sans-tamil-tamil-800-normal.woff2','./fonts/noto-sans-telugu-telugu-400-normal.woff2','./fonts/noto-sans-telugu-telugu-600-normal.woff2','./fonts/noto-sans-telugu-telugu-800-normal.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // App-Seite: erst Netz (damit Updates ankommen), offline aus dem Speicher
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put('./index.html', c)); return r; })
      .catch(() => caches.match('./index.html')));
    return;
  }
  // Eigene Dateien (Schriften, Symbole): erst Speicher, sonst Netz und merken
  if (url.origin === location.origin) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); }
      return r;
    })));
  }
});
