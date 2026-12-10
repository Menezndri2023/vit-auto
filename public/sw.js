// VIT AUTO — Service Worker v7
//
// ═══════════════════════════════════════════════════════════════════════════
// PANNE DU 2026-09-11 — PLUS AUCUNE IMAGE NE S'AFFICHAIT
// ═══════════════════════════════════════════════════════════════════════════
// Mesuré sur la production, même page, même navigateur :
//   • service worker BLOQUÉ  → 8/8 images affichées, 0 échec réseau ;
//   • service worker ACTIF   → 2/8 images affichées, 37 252 requêtes en échec.
//
// Deux défauts, dans la branche « image » :
//
//  1. `.catch(() => cached)` renvoyait `undefined` quand rien n'était en cache.
//     `event.respondWith(undefined)` ne « laisse pas passer » la requête : il
//     la fait ÉCHOUER (net::ERR_FAILED). Une simple erreur de mise en cache
//     détruisait donc une réponse réseau parfaitement valide.
//
//  2. `cache.put()` n'était ni attendu ni protégé. Le stockage se remplit vite
//     avec des photos de 100 à 300 Ko ; au premier QuotaExceededError, la
//     promesse était rejetée, on retombait sur le défaut n° 1, et TOUTES les
//     images cessaient de s'afficher — d'un coup, sans rien changer au site.
//
// Règles retenues :
//   • une défaillance du cache ne doit JAMAIS dégrader une réponse réseau ;
//   • `respondWith` ne reçoit jamais `undefined` ;
//   • les images d'un autre domaine (CDN) ne sont plus interceptées du tout —
//     ImageKit les sert déjà avec `max-age=31536000`, et le cache HTTP du
//     navigateur fait ce travail mieux que nous, sans consommer le quota du
//     Cache Storage.
// v8 (2026-12-10) : le cache v7 gardait le favicon d'avant la refonte du logo.
// v10 (2026-12-10) : favicon.svg dimensionné (width/height) pour Safari.
const CACHE_NAME    = 'vit-auto-v10';
// `'/'` (index.html) n'est PLUS précaché. Un index.html mis en cache référence
// les fichiers JS/CSS à empreinte du déploiement de ce moment-là ; après le
// déploiement suivant, l'hébergeur ne les sert plus. Servi depuis le cache à
// la moindre coupure réseau, il donnait une page sans style ni script — du
// HTML nu. Constaté par l'exploitant le 2026-09-12, après douze déploiements
// la veille. Le repli hors ligne est une page autonome, sans aucun fichier à
// empreinte, qui ne peut donc pas se périmer.
const STATIC_ASSETS = [
  '/offline.html',
  '/manifest.json',
  '/favicon.svg',
];

self.addEventListener('install', (event) => {
  // `catch` sur l'ensemble : si UN seul fichier de la liste manque, `addAll`
  // rejette en bloc et le service worker ne s'installe jamais.
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // La montée de version purge les caches précédents — dont celui, saturé, qui
  // a produit la panne.
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .catch(() => {})
  );
  self.clients.claim();
});

// Met en cache sans jamais laisser l'échec remonter : le quota peut être plein,
// la réponse opaque, le stockage indisponible en navigation privée. Aucun de
// ces cas ne doit empêcher la ressource d'être servie.
function mettreEnCache(cache, request, response) {
  try {
    cache.put(request, response.clone()).catch(() => {});
  } catch { /* réponse non clonable ou stockage refusé */ }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  let url;
  try { url = new URL(request.url); } catch { return; }

  // Seules les requêtes GET sont cachables — un POST passé à `cache.put` lève.
  if (request.method !== 'GET') return;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/@')) return;
  if (url.pathname.startsWith('/src/')) return;
  if (url.searchParams.has('v')) return;
  if (url.searchParams.has('t')) return;

  // JS/CSS avec hash Vite → toujours réseau
  if (request.destination === 'script' || request.destination === 'style') return;

  // AUCUNE requête vers un autre domaine n'est relayée par ce service worker.
  //
  // Un `fetch()` exécuté ICI relève de la directive `connect-src` de la CSP
  // du worker — pas de `font-src`, `img-src` ou `style-src` comme le ferait
  // la même requête émise par la page. Or `connect-src` ne liste que notre API
  // et quelques services de données : tout ce que le worker relayait vers un
  // tiers était donc BLOQUÉ, et la promesse rejetée faisait échouer la
  // requête (`net::ERR_FAILED`) au lieu de la laisser passer.
  // Mesuré en production le 2026-09-11 : Poppins ne se chargeait sur AUCUNE
  // page à partir de la deuxième navigation — la première n'est pas encore
  // contrôlée par le worker, ce qui masquait le défaut à toute vérification
  // faite dans un contexte neuf. Même mécanisme que la panne des images.
  // Les ressources tierces (polices Google, images ImageKit) arrivent avec un
  // cache HTTP d'un an : les recopier dans le Cache Storage n'apportait rien.
  if (url.origin !== self.location.origin) return;

  if (request.destination === 'image') {
    // Images d'un AUTRE domaine (ImageKit, Unsplash) : jamais interceptées.
    // Elles arrivent avec un cache HTTP d'un an ; les recopier dans le Cache
    // Storage n'apporte rien et sature le quota — c'est ce qui a cassé la
    // production.
    if (url.origin !== self.location.origin) return;

    event.respondWith(
      caches.open(CACHE_NAME)
        .then((cache) => cache.match(request).then((cached) => {
          const reseau = fetch(request).then((response) => {
            if (response.ok) mettreEnCache(cache, request, response);
            return response;
          });
          // `cached || reseau` et jamais `undefined` : si le réseau échoue sans
          // copie en cache, on laisse l'échec RÉSEAU se produire, ce qui n'est
          // pas la même chose qu'un service worker qui casse la requête.
          return cached || reseau;
        }))
        // Toute défaillance du cache lui-même : on sert le réseau, sans filtre.
        .catch(() => fetch(request))
    );
    return;
  }

  if (request.mode === 'navigate') {
    // Toujours le réseau, JAMAIS un index.html en cache (voir STATIC_ASSETS).
    // Hors ligne : la page autonome. `Response` de repli explicite plutôt
    // qu'`undefined`, qui ferait échouer la navigation au lieu d'afficher
    // quelque chose.
    event.respondWith(
      fetch(request)
        .catch(() => caches.match('/offline.html')
          .then((r) => r || new Response(
            '<!doctype html><meta charset="utf-8"><title>Hors ligne</title>'
            + '<p style="font-family:system-ui;padding:2rem">Connexion indisponible. Réessayez.</p>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          )))
    );
    return;
  }

  // Appels de données tiers (géolocalisation IP, géocodage inverse…) → JAMAIS
  // mis en cache. Ils tombaient jusqu'ici dans le "cache first" ci-dessous, qui
  // n'a ni expiration ni revalidation : un premier chargement derrière un VPN
  // (ou en déplacement) figeait DÉFINITIVEMENT le pays détecté, donc la devise
  // affichée et le filtrage du catalogue.
  if (request.destination === '' && url.origin !== self.location.origin) return;

  // Polices et autres ressources statiques tierces → Cache First
  event.respondWith(
    caches.match(request)
      .then((cached) => cached || fetch(request).then((response) => {
        if (response.ok && url.origin !== self.location.origin) {
          caches.open(CACHE_NAME).then((cache) => mettreEnCache(cache, request, response)).catch(() => {});
        }
        return response;
      }))
      .catch(() => fetch(request))
  );
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let data;
  try { data = event.data.json(); } catch { return; }
  event.waitUntil(
    self.registration.showNotification(data.titre || 'VIT AUTO', {
      body:    data.message || '',
      icon:    '/icons/icon-192x192.png',
      badge:   '/icons/icon-72x72.png',
      data:    { url: data.lien || '/' },
      vibrate: [200, 100, 200],
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.openWindow(event.notification.data?.url || '/')
  );
});
