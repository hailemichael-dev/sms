/* Aggressive browser push service worker for SMS Portal.
   Displays high-visibility OS notifications whether tabs are open, backgrounded, or closed.
   Caches nothing on purpose so stale application code is never served. */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function buildOptions(data) {
  return {
    body: data.body || '',
    icon: '/icon_logo.png',
    badge: '/icon_logo.png',
    tag: data.tag || `sms-${Date.now()}`,
    renotify: true,
    requireInteraction: true,
    silent: false,
    vibrate: [200, 100, 200],
    timestamp: Date.now(),
    data: { url: data.url || '/notifications' },
  };
}

self.addEventListener('push', (event) => {
  let data;
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'SMS Portal';
  event.waitUntil(self.registration.showNotification(title, buildOptions(data)));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/notifications', self.location.origin);

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin !== target.origin) continue;
        await client.focus();
        if (client.navigate) await client.navigate(target.href).catch(() => {});
        return;
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'show-notification') return;

  event.waitUntil(
    self.registration.showNotification(data.title || 'SMS Portal', buildOptions(data)),
  );
});
