/* Eiland – Service Worker: zeigt Push-Nachrichten an und öffnet beim Antippen den Tisch. Er speichert keine Seiten zwischen.
   Aufbau der Nachricht: siehe senden() in quellen/src/push.js. */
'use strict';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let n = {}; try { n = e.data.json().notification || {}; } catch (_) {}
  // Immer etwas anzeigen: Nach stillen Nachrichten entzieht Safari die Erlaubnis.
  const zeigen = self.registration.showNotification(n.title || 'Eiland', { body: n.body || '', lang: 'de', tag: n.tag || 'eiland', renotify: true, icon: 'icon-192.png', badge: 'badge.png', data: { url: n.navigate || './' } });
  const zahl = Number(n.app_badge) && self.navigator.setAppBadge ? self.navigator.setAppBadge(Number(n.app_badge)).catch(() => {}) : null;
  e.waitUntil(Promise.all([zeigen, zahl]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const offen = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }), c = offen.find(x => x.focused) || offen.find(x => x.visibilityState === 'visible') || offen[0];
    if (!c) return self.clients.openWindow(url);
    c.postMessage({ eiland: 'tisch', code: new URL(url).searchParams.get('tisch') });
    try { return await c.focus(); } catch (_) {}
  })());
});
