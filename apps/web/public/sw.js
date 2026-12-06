// Intentionally no CacheStorage. Private HTML, authentication, API responses and media remain online-only.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width"><title>STT Social offline</title><body style="background:#181917;color:#f2f0e9;font:18px sans-serif;padding:40px"><h1>Você está offline</h1><p>Conecte-se para acessar seu acervo com segurança.</p><a style="color:#f2a35f" href="/">Tentar novamente</a></body></html>',
    {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )));
});
