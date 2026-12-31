// ملفات التطبيق: الشبكة أولًا. المكتبات والنموذج (نسخ ثابتة): الذاكرة أولًا عشان يشتغل بدون إنترنت.
const APP = 'shahi-app-12', LIBS = 'shahi-libs-1';
const SHELL = ['./', 'app.js', 'db.js', 'vision.js', 'timer.js', 'text.js', 'catalog.js', 'advise.js', 'style.css', 'manifest.webmanifest', 'icon-180.png', 'logo.svg'];
const LIB_HOSTS = ['cdn.jsdelivr.net', 'fastly.jsdelivr.net', 'storage.googleapis.com'];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('shahi-') && k !== APP && k !== LIBS) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (LIB_HOSTS.includes(url.host)) e.respondWith((async () => {
    const c = await caches.open(LIBS);
    const hit = await c.match(e.request.url);
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.ok && res.status === 200) e.waitUntil(c.put(e.request.url, res.clone()));
    return res;
  })());
  else if (url.origin === location.origin) e.respondWith((async () => {
    const c = await caches.open(APP);
    try {
      const res = await fetch(e.request, { cache: 'no-cache' }); // GitHub يخلي المتصفح يحتفظ بالقديم 10 دقايق
      if (res.ok) e.waitUntil(c.put(e.request, res.clone()));
      return res;
    } catch (err) {
      const hit = await c.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    return open ? open.focus() : self.clients.openWindow('./' + (e.notification.data ?? ''));
  })());
});
