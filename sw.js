/* Install the vocabulary and reader together. Serve a fresh release online, with an offline fallback. */
const CACHE='lemma-v3';
const SHELL=['./','./index.html','./app.css?v=lemma3','./i18n.js?v=lemma3','./progress.js?v=lemma3','./app.js?v=lemma3','./cards.json','./manifest.webmanifest','./nia-192.png','./nia-512.png','./nia-touch.png','./nia-favicon.png'];
const allowed=new Set(SHELL.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key==='nia-v1'||(key.startsWith('lemma-')&&key!==CACHE)).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||!req.url.startsWith(self.registration.scope)||url.origin!==location.origin)return;
  if(req.mode==='navigate'){
    event.respondWith(fetch(req).catch(()=>caches.match('./index.html')));return;
  }
  if(!allowed.has(req.url))return;
  event.respondWith(caches.open(CACHE).then(async cache=>{
    const hit=await cache.match(req);if(hit&&!url.pathname.endsWith('/cards.json'))return hit;
    try{const fresh=await fetch(req);if(fresh.ok){await cache.put(req,fresh.clone());return fresh;}return hit||fresh;}
    catch(err){if(hit)return hit;throw err;}
  }));
});
