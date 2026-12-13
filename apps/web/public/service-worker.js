// Self-unregistering cleanup worker for users upgrading from v1.x CRA Workbox caches.
// Ensures direct navigation to "/" always serves the latest v3 HTML/assets.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      } catch {
        // ignore cache deletion errors
      }
      try {
        await self.registration.unregister();
      } catch {
        // ignore unregister errors
      }
      try {
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clients) {
          client.navigate(client.url);
        }
      } catch {
        // ignore navigation errors
      }
    })(),
  );
});
