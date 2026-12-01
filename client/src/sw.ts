import { precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

declare const self: any;

precacheAndRoute(self.__WB_MANIFEST || []);

registerRoute(
  ({ url }: { url: URL }) => /^https:\/\/[abc]\.tile\.openstreetmap\.org\/.*/i.test(url.href),
  new CacheFirst({
    cacheName: 'osm-tiles',
    plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 86400 * 7 })],
  })
);

registerRoute(
  ({ url }: { url: URL }) => url.pathname.startsWith('/api/'),
  new NetworkFirst({
    cacheName: 'api-get',
    networkTimeoutSeconds: 4,
    plugins: [new ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 300 })],
  }),
  'GET'
);

self.addEventListener('push', (event: any) => {
  let data: { title?: string; body?: string; url?: string; type?: string } = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data?.text() || 'You have a new SpotEarn update.' };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'SpotEarn', {
      body: data.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: data.url || '/app' },
      tag: data.type || 'spotearn',
    })
  );
});

self.addEventListener('notificationclick', (event: any) => {
  event.notification.close();
  const target = event.notification.data?.url || '/app';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients: any[]) => {
      const existing = clients.find((client) => new URL(client.url).origin === self.location.origin);
      if (existing) {
        existing.navigate(target);
        return existing.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});
