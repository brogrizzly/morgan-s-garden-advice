/* Static project-subpath-safe planner cache. No user records or API requests cached. */
const ROOT = new URL('./', self.location.href);
const CACHE_PREFIX = 'morgan-garden-planner:' + ROOT.pathname + ':';
const CACHE = CACHE_PREFIX + '__MORGAN_BUILD_ID__';
const SHELL = ROOT.href;
const ASSETS = new URL('../assets/', ROOT);
const localFiles = ['garden-planner.webmanifest','garden-planner-icon-192.png','garden-planner-icon-512.png'].map(path => new URL(path, ROOT).href);
const allowed = url => url.origin === ROOT.origin && (url.pathname.startsWith(ASSETS.pathname) || localFiles.includes(url.href));
async function cacheShell() {
  const cache = await caches.open(CACHE);
  const res = await fetch(SHELL,{cache:'reload'});
  if (!res.ok) throw new Error('Planner shell unavailable');
  const html = await res.clone().text();
  const refs = [...html.matchAll(/(?:src|href)=["']([^"'#]+)["']/g)].map(m => new URL(m[1],ROOT)).filter(allowed).map(u => u.href);
  // Install must fail if any required bundle, manifest or icon could not be cached.
  await cache.addAll([...new Set([...localFiles,...refs])]);
  await cache.put(SHELL,res);
}
self.addEventListener('install',event=>event.waitUntil(cacheShell().then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await Promise.all((await caches.keys()).filter(key=>key.startsWith(CACHE_PREFIX)&&key!==CACHE).map(key=>caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  if (event.request.method!=='GET') return;
  const url=new URL(event.request.url);
  if (url.origin!==ROOT.origin) return;
  if (event.request.mode==='navigate' && (url.pathname===ROOT.pathname || url.pathname===ROOT.pathname+'index.html')) {
    event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(SHELL))||fetch(event.request)));
    return;
  }
  if (!allowed(url)) return;
  event.respondWith(caches.open(CACHE).then(async cache=>{
    const hit=await cache.match(event.request);
    if(hit) return hit;
    const response=await fetch(event.request);
    if(response.ok) await cache.put(event.request,response.clone());
    return response;
  }));
});
