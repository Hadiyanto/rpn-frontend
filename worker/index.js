// Custom service worker code, bundled by @ducanh2912/next-pwa into public/js/worker-*.js and
// imported by the generated sw.js (next.config.js: customWorkerSrc "worker").
// Push payload from the backend (services/push.service.ts): { title, body, url, tag?, requireInteraction? }.

self.addEventListener('push', (event) => {
    if (!event.data) return;

    let data = {};
    try {
        data = event.data.json();
    } catch {
        data = { title: 'RPN', body: event.data.text() };
    }

    const { title = 'RPN', body = '', url = '/orders', tag, requireInteraction = true } = data;

    // The volume itself is the phone's notification volume; these options make the alert as
    // noticeable as the web allows: it stays until tapped, re-alerts for the same tag, vibrates long.
    event.waitUntil(
        self.registration.showNotification(title, {
            body,
            icon: '/images/android-chrome-192x192.png',
            badge: '/images/android-chrome-192x192.png',
            data: { url },
            tag,
            renotify: Boolean(tag),
            requireInteraction,
            silent: false,
            vibrate: [400, 150, 400, 150, 400],
        })
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = new URL(event.notification.data?.url || '/orders', self.location.origin).href;
    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
            // Reuse an open RPN tab: go to the order (e.g. /orders?order=123) and bring it to front.
            for (const client of clientList) {
                if (new URL(client.url).origin !== self.location.origin) continue;
                if ('navigate' in client && client.url !== url) await client.navigate(url).catch(() => undefined);
                if ('focus' in client) return client.focus();
            }
            if (self.clients.openWindow) return self.clients.openWindow(url);
        })
    );
});
