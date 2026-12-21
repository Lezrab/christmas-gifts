// Permet d'installer le site comme une application, et affiche une page claire sans connexion.
// Volontairement minimal : aucune page ni donnée du site n'est gardée, donc une mise en ligne
// est visible tout de suite et rien de privé ne reste sur l'appareil.
// Après un changement de offline.html : augmenter le numéro.
const CACHE = 'hors-ligne-1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.add(new Request('/offline.html', { cache: 'reload' }))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => caches.match('/offline.html')));
});
