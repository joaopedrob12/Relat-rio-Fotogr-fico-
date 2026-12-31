// Service Worker: guarda o aplicativo inteiro no aparelho e o serve sem internet.
// Dados e fotos NÃO passam por aqui; ficam no IndexedDB.
const CACHE = 'app-__VERSAO__'
const ARQUIVOS = __ARQUIVOS__

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' })))))
})
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('app-') && k !== CACHE) await caches.delete(k)
    await self.clients.claim()
  })())
})
self.addEventListener('message', (e) => { if (e.data === 'atualizar') self.skipWaiting() })
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return
  const escopo = new URL(self.registration.scope).pathname
  // ignoreVary: o servidor pode mandar "Vary: Origin", e sem isso o arquivo guardado não seria encontrado sem internet.
  // Só responde pela raiz do app; outras páginas do mesmo site seguem normais.
  if (e.request.mode === 'navigate') {
    if (u.pathname !== escopo && u.pathname !== escopo + 'index.html') return
    e.respondWith(caches.open(CACHE).then((c) => c.match('index.html', { ignoreVary: true })).then((r) => r ?? fetch(e.request)))
    return
  }
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true, ignoreVary: true })).then((r) => r ?? fetch(e.request)))
})
