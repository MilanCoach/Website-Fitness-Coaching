// Build replaces both placeholders. Only this explicit list of public assets
// and the empty app shell may enter Cache Storage. Client APIs never do.
const CACHE='mg-coaching-public-__PWA_BUILD__';
const ASSETS=__PWA_ASSETS__;
const allowed=new Set(ASSETS);
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS.map(path=>new Request(path,{cache:'reload',credentials:'omit'}))))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith('mg-coaching-public-')&&name!==CACHE)await caches.delete(name);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||!allowed.has(url.pathname))return;
 event.respondWith((async()=>{const cache=await caches.open(CACHE),cached=await cache.match(url.pathname);if(cached)return cached;const response=await fetch(request);if(response.ok&&!response.headers.get('Set-Cookie'))await cache.put(url.pathname,response.clone());return response;})());
});
self.addEventListener('push',event=>event.waitUntil((async()=>{
 let payload={};try{payload=event.data?.json()||{};}catch{}
 const stale=Number.isFinite(payload.expiresAt)&&payload.expiresAt<Date.now();let url;try{url=new URL(payload.url||'/#view=updates',self.location.origin);}catch{url=new URL('/#view=updates',self.location.origin);}const safeURL=url.origin===self.location.origin?url.href:new URL('/#view=updates',self.location.origin).href;
 await self.registration.showNotification(stale?'Coaching update':String(payload.title||'Coaching update').slice(0,120),{
  body:stale?'Open the app to see your latest updates.':String(payload.body||'Open the app to see the details.').slice(0,400),
  icon:'/assets/pwa/icon-192.png',badge:'/assets/pwa/icon-192.png',tag:String(payload.tag||'mg-update').slice(0,200),
  data:{url:stale?new URL('/#view=updates',self.location.origin).href:safeURL,notificationId:stale?null:payload.notificationId||null}
 });
 if(Number.isSafeInteger(payload.badge)&&payload.badge>=0){try{if(payload.badge)await self.navigator.setAppBadge?.(payload.badge);else await self.navigator.clearAppBadge?.();}catch{}}
})()));
self.addEventListener('notificationclick',event=>{
 event.notification.close();event.waitUntil((async()=>{
  const data=event.notification.data||{},url=new URL(data.url||'/#view=updates',self.location.origin);if(url.origin!==self.location.origin)return;
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true}),client=windows.find(window=>new URL(window.url).origin===self.location.origin);
  if(client){await client.focus();if(data.notificationId)client.postMessage({type:'MG_NOTIFICATION_OPEN',notificationId:data.notificationId});else await client.navigate(url.href);return;}
  await self.clients.openWindow(url.href);
 })());
});
