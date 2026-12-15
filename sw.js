// Service worker: makes the app work offline.
// Everything is stored so the app works without internet.
const VERSION = 'psc-v3';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/styles.css',
  './js/app.js', './js/store.js', './js/data.js', './js/feed.js', './js/mock.js', './js/views.js', './js/util.js',
  './js/sync.js', './js/firebase-config.js',
  './data/exams.json', './data/questions.json', './data/notes.json', './data/current-affairs.json',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Own files: network first (so app updates and new questions arrive), cache when offline.
  if (url.origin === location.origin) {
    // no-cache: ask the server if the file changed (cheap), so updates show up at once.
    e.respondWith((req.mode === 'navigate' ? fetch(req) : fetch(req, { cache: 'no-cache' })).then(res => {
      const copy = res.clone();
      caches.open(VERSION).then(c => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }
  // Other sites: only fonts and the Firebase library files are cached. Login and the database
  // (googleapis.com, firebaseapp.com …) go straight to the network.
  const isFirebaseLib = url.host === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/');
  if (!url.host.includes('fonts.g') && !isFirebaseLib) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(VERSION).then(c => c.put(req, copy));
    }
    return res;
  })));
});

// Push reminders, sent by tools/send_reminders.py (GitHub Actions) once Firebase is set up.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'PSC പഠനം', {
    body: d.body || 'ഇന്നത്തെ പഠനം തുടങ്ങാം! 📚',
    icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: d.tag || 'psc-reminder', renotify: true,
    data: { url: d.url || './#/feed' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || './', self.registration.scope).href;
  // Use the open app window if there is one, otherwise open the app.
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const w = list.find(c => c.url.startsWith(self.registration.scope));
    if (!w) return self.clients.openWindow(url);
    return w.focus().then(() => w.navigate(url)).catch(() => self.clients.openWindow(url));
  }));
});
