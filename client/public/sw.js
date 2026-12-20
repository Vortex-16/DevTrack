self.addEventListener('install', () => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

// Network pass-through so Chrome/Edge/Android recognizes DevTrack as an installable PWA
// without ever serving stale API or auth responses.
self.addEventListener('fetch', () => {});
