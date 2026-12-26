// Only the anonymous public document and its build assets may enter this cache.
const cacheName = 'hulog-shell-v2'
const anonymous = { credentials: 'omit', cache: 'reload', redirect: 'error' }

async function installShell() {
  const response = await fetch('/', anonymous)
  if (
    !response.ok ||
    response.headers.get('X-Hulog-Shell') !== 'public' ||
    !response.headers.get('Content-Type')?.startsWith('text/html')
  ) {
    throw new Error('No public shell')
  }
  const html = await response.clone().text()
  const assets = new Set(['/manifest.webmanifest', '/hulog.svg'])
  for (const match of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?]+)"/g)) {
    assets.add(match[1])
  }
  const cache = await caches.open(cacheName)
  await cache.addAll([...assets].map(path => new Request(path, anonymous)))
  await cache.put('/', response)
}

self.addEventListener('install', event => event.waitUntil(installShell()))
self.addEventListener('activate', event =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('hulog-shell-') && name !== cacheName) await caches.delete(name)
      }
      await self.clients.claim()
    })(),
  ),
)

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.search ||
    request.headers.has('Authorization') ||
    request.headers.has('RSC')
  )
    return
  const home = request.mode === 'navigate' && url.pathname === '/'
  if (
    !home &&
    !url.pathname.startsWith('/_next/static/') &&
    !['/manifest.webmanifest', '/hulog.svg'].includes(url.pathname)
  )
    return
  event.respondWith(
    fetch(request).catch(async () => {
      const cache = await caches.open(cacheName)
      return (await cache.match(url.pathname, { ignoreVary: true })) || Response.error()
    }),
  )
})
