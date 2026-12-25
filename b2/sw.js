/* B2 Startklar – Offline-Speicher. Bei jeder App-Änderung VERSION erhöhen. */
const VERSION = 'b2-v105';
// Dauerhafter Speicher für Dateien, die sich (fast) nie ändern: Schriften, Symbole,
// Audio, Sprachdateien. Wird bei Versionswechsel NICHT gelöscht.
const RT = 'b2-dauer-1';
// Beim Installieren nur das Nötigste laden (App-Seite + Grundschrift + Symbole).
// Alles andere (Zusatzschriften, Sprachdateien, Audio) kommt erst bei Bedarf.
const SHELL = ['./manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-512-maskable.png', './icons/apple-touch-icon.png',
  './fonts/figtree-latin-400-normal.woff2', './fonts/figtree-latin-600-normal.woff2', './fonts/figtree-latin-800-normal.woff2'];
// Wie lange beim Start höchstens auf das Netz gewartet wird, bevor die gespeicherte App startet.
const NETZ_MS = 2500;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(async c => {
    // App-Seite immer frisch vom Server holen (nicht aus dem Browser-Zwischenspeicher)
    const r = await fetch(new Request('./index.html', { cache: 'no-cache' }));
    if (!r.ok) throw new Error('index ' + r.status);
    await c.put('./index.html', r);
    const rt = await caches.open(RT);
    await Promise.all(SHELL.map(async u => { if (!(await rt.match(u))) { try { const x = await fetch(u); if (x.ok) await rt.put(u, x); } catch (_) {} } }));
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== RT).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

function seiteMerken(r) { if (r && r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put('./index.html', c)); } return r; }

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // App-Seite: erst Netz (damit Updates ankommen), aber höchstens NETZ_MS warten –
  // dann startet die gespeicherte App sofort. Das Netz lädt im Hintergrund weiter.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const gespeichert = await caches.match('./index.html');
      // Ganze Seite abwarten (nicht nur den Anfang), damit eine halb geladene Seite nicht hängen bleibt
      const netz = fetch(req).then(r => r.ok ? r.blob().then(b => new Response(b, { status: r.status, statusText: r.statusText, headers: r.headers })) : r);
      if (!gespeichert) return netz.then(seiteMerken).catch(() => Response.error());
      const merken = netz.then(seiteMerken).catch(() => null);
      e.waitUntil(merken);
      const zeit = new Promise(res => setTimeout(() => res(null), NETZ_MS));
      const r = await Promise.race([merken, zeit]);
      return (r && r.ok) ? r : gespeichert;
    })());
    return;
  }
  if (url.origin !== location.origin) return;
  const p = url.pathname;
  // Sprachdateien und Audio-Liste: sofort aus dem Speicher, im Hintergrund aktualisieren
  if (/\/lang\/[^/]+\.json$/.test(p) || /\/audio\/index\.json$/.test(p)) {
    e.respondWith(caches.open(RT).then(async c => {
      const key = url.origin + p;
      const hit = await c.match(key);
      const netz = fetch(req).then(r => { if (r.status === 200) c.put(key, r.clone()); return r; });
      if (hit) { e.waitUntil(netz.catch(() => {})); return hit; }
      return netz;
    }));
    return;
  }
  // Schriften, Symbole, Audio: erst Speicher, sonst Netz und dauerhaft merken
  if (/\/(fonts|icons|audio)\//.test(p) || p.endsWith('manifest.webmanifest')) {
    if (req.headers.has('range')) return; // Audio-Teilanfragen direkt ans Netz/Browser
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.status === 200) { const c = r.clone(); caches.open(RT).then(x => x.put(req, c)); }
      return r;
    })));
    return;
  }
  // Übrige eigene Dateien (z. B. Bibliotheken): erst Speicher, sonst Netz und für diese Version merken
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.status === 200) { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); }
    return r;
  })));
});
