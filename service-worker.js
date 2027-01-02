/* Francelec Terrain – garde l'appli sur le téléphone pour qu'elle s'ouvre sans réseau. */
const VERSION = 'francelec-v10';
const FICHIERS = ['./', 'index.html', 'hors-ligne.js', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png', 'icone-180.png', 'logo.png', 'marque.png',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css', 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.hostname.endsWith('google.com') || u.hostname.endsWith('googleusercontent.com')) return; // les données passent toujours par le réseau
  const local = u.origin === location.origin;
  if (local || u.hostname === 'cdnjs.cloudflare.com') {
    // réseau d'abord (pour avoir la dernière version), sinon la copie gardée
    e.respondWith(fetch(r).then(rep => { if (rep.ok) { const c = rep.clone(); caches.open(VERSION).then(x => x.put(r, c)); } return rep; })
      .catch(() => caches.match(r).then(m => m || (r.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
  }
  // tuiles de carte : réseau seulement, et la carte reste vide hors ligne
});
