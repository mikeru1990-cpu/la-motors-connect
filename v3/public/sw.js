const CACHE='garage-os-shell-v1';
const OFFLINE='/offline';
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([OFFLINE,'/garage-os-icon.svg'])));
 self.skipWaiting();
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));
 self.clients.claim();
});
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url);
 if(url.origin!==self.location.origin)return;
 if(event.request.mode==='navigate'){
  event.respondWith(fetch(event.request).catch(()=>caches.match(OFFLINE)));
  return;
 }
 if(url.pathname==='/garage-os-icon.svg'){
  event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request)));
 }
});
