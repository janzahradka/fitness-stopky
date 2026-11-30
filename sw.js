/* Offline + aktualizace.

   VERSION dosadí při nasazení workflow `.github/workflows/pages.yml`
   (zkrácený SHA commitu). Každé nasazení tak změní obsah sw.js, prohlížeč
   to při kontrole (`registration.update()`) pozná, nainstaluje nový worker
   a ten stáhne čerstvé soubory do nové cache. Stránka pak na
   `controllerchange` sama znovu načte (app.js, „Aktualizace“).

   Předvolby (oblíbené, poslední nastavení) jsou v localStorage — tu worker
   ani znovunačtení nemažou, mění se jen cache souborů. */
const VERSION = '__VERSION__';
const DEV = VERSION.startsWith('__'); // lokální běh bez nasazení
const CACHE = `fitness-stopky-${VERSION}`;
const FILES = [
  './', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' obejde HTTP cache prohlížeče — jinak by nová verze
  // workeru mohla uložit staré soubory.
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'version') e.source.postMessage({ version: VERSION });
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).origin !== location.origin) return;
  if (DEV) {
    // Lokálně vždy čerstvé soubory, cache jen jako záloha offline.
    e.respondWith(fetch(e.request).catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  // Nasazeno: soubory z cache této verze (rychlé i bez signálu ve fitku).
  // Novou verzi přináší nový worker, ne tahle cesta.
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)),
  );
});
