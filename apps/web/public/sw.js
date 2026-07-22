/* Web Push service worker for LiveChat notifications. */
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'LiveChat', body: event.data.text() };
  }
  const title = payload.title || 'LiveChat';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: payload.data || {},
      tag: payload.data?.messageId || payload.data?.conversationId || undefined,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const d = event.notification.data || {};
  let url = '/';
  if (d.channelId && d.workspaceId) {
    url = `/workspace/${d.workspaceId}/channel/${d.channelId}`;
    if (d.messageId) url += `?jump=${d.messageId}`;
  } else if (d.conversationId && d.workspaceId) {
    url = `/workspace/${d.workspaceId}/dm/${d.conversationId}`;
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      // Focus an existing tab if one is open, else open a new one
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          client.navigate?.(url);
          return;
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
