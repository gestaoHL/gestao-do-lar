// Guarda apenas arquivos estáticos deste site. Nada do Supabase (outra origem) passa por aqui.
const CACHE = 'casa-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (evento) => {
  const { request } = evento;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const fixo = request.url.includes('/assets/'); // nomes com hash: nunca mudam
  evento.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (fixo) {
      const guardado = await cache.match(request);
      if (guardado) return guardado;
    }
    try {
      const resposta = await fetch(request);
      if (resposta.ok) cache.put(request, resposta.clone());
      return resposta;
    } catch (erro) {
      const guardado = await cache.match(request);
      if (guardado) return guardado;
      throw erro;
    }
  })());
});
