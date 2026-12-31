/* ============================================================================
 * Service Worker — اعلان‌های یادآوری مرورگر کروم (Web Push + کلیک روی اعلان)
 * مسیرها نسبت به self.registration.scope ساخته می‌شوند تا روی Cloudflare و GitHub Pages کار کنند.
 * ============================================================================ */
'use strict';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    if (event.data) payload = event.data.json();
  } catch {
    try {
      payload = { body: event.data ? event.data.text() : '' };
    } catch {
      payload = {};
    }
  }

  const title = (typeof payload.title === 'string' && payload.title.trim())
    ? payload.title.trim()
    : 'یادآوری';
  const body = (typeof payload.body === 'string' && payload.body.trim())
    ? payload.body.trim()
    : 'یک یادآوری جدید برات ثبت شده.';
  const relUrl = (typeof payload.url === 'string' && payload.url.trim())
    ? payload.url.trim()
    : 'reminders';
  const targetUrl = new URL(relUrl.replace(/^\/+/, ''), self.registration.scope).href;
  const iconUrl = new URL('img/couple.jpg', self.registration.scope).href;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      dir: 'rtl',
      lang: 'fa',
      icon: iconUrl,
      badge: iconUrl,
      tag: payload.tag || 'mahdieh-reminder',
      renotify: true,
      data: { url: targetUrl }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const fallbackUrl = new URL('reminders', self.registration.scope).href;
  const targetUrl = (event.notification.data && event.notification.data.url) || fallbackUrl;

  event.waitUntil((async () => {
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windowClients) {
      if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
        if ('navigate' in client && client.url !== targetUrl) {
          try { await client.navigate(targetUrl); } catch {}
        }
        return client.focus();
      }
    }
    if (self.clients.openWindow) {
      return self.clients.openWindow(targetUrl);
    }
  })());
});
