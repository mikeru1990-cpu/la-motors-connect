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

self.addEventListener('push',event=>{
 let data={title:'Garage OS',body:'You have a new update.',url:'/'};
 try{
  if(event.data){
   const parsed=event.data.json();
   data={...data,...parsed};
  }
 }catch{
  if(event.data)data.body=event.data.text();
 }
 event.waitUntil(
  self.registration.showNotification(data.title,{
   body:data.body,
   icon:'/garage-os-icon.svg',
   badge:'/garage-os-icon.svg',
   data:{url:data.url||'/'},
   tag:data.tag||undefined,
   renotify:!!data.tag
  })
 );
});

self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const target=new URL(event.notification.data?.url||'/',self.location.origin).href;
 event.waitUntil(
  self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients=>{
   for(const client of clients){
    if(client.url===target&&'focus'in client)return client.focus();
   }
   if(self.clients.openWindow)return self.clients.openWindow(target);
  })
 );
});
