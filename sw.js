// =====================================================================
// Service Worker — Patrimoine Dashboard
// =====================================================================

self.addEventListener('install',  () => self.skipWaiting());
self.addEventListener('activate', e  => e.waitUntil(clients.claim()));

// ── Réception d'un message push ─────────────────────────────────────
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch(e) { data = { title: 'Patrimoine', body: event.data ? event.data.text() : '' }; }

  const title   = data.title  || 'Patrimoine Dashboard';
  const options = {
    body:    data.body   || '',
    icon:    data.icon   || './favicon.ico',
    badge:   data.badge  || './favicon.ico',
    tag:     data.tag    || 'patrimoine-notif',
    renotify: true,
    requireInteraction: false,
    data: { url: data.url || self.registration.scope }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// ── Clic → ouvre / focus le site ────────────────────────────────────
self.addEventListener('notificationclick', event => {
  event.notification.close();
  // Sur GitHub Pages, plusieurs applications peuvent partager une origine.
  const scope = self.registration.scope;
  let url = scope;
  try {
    const target = new URL(event.notification.data?.url || scope, scope);
    if (target.href.startsWith(scope)) url = target.href;
  } catch { /* L'adresse par défaut reste celle de l'application. */ }
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if (c.url.startsWith(scope) && 'focus' in c) return c.focus();
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});
