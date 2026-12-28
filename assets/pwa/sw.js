// Build replaces both placeholders. Only this explicit list of public assets
// and the empty app shell may enter Cache Storage. Client APIs never do.
const CACHE='mg-coaching-public-__PWA_BUILD__';
const ASSETS=__PWA_ASSETS__;
const allowed=new Set(ASSETS);
const pushWords={
 en:['Coaching update','Open the app to see your latest updates.','Open the app to see the details.'],
 de:['Coaching-Update','Öffne die App, um deine neuesten Updates zu sehen.','Öffne die App, um die Details zu sehen.'],
 fr:['Mise à jour du coaching','Ouvre l’application pour voir tes dernières mises à jour.','Ouvre l’application pour voir les détails.'],
 sr:['Coaching obaveštenje','Otvori aplikaciju da vidiš najnovija obaveštenja.','Otvori aplikaciju da vidiš detalje.']
};
// Installation is all-or-nothing. Failed downloads leave the active cache and
// its offline interface intact, and do not leave a partial candidate behind.
self.addEventListener('install',event=>event.waitUntil((async()=>{try{const cache=await caches.open(CACHE);await cache.addAll(ASSETS.map(path=>new Request(path,{cache:'reload',credentials:'omit'})));}catch(error){await caches.delete(CACHE);throw error;}})()));
let updateActivation=null;
self.addEventListener('message',event=>{
 if(event.data?.type!=='MG_ACTIVATE_UPDATE'||!event.source?.url||new URL(event.source.url).origin!==self.location.origin)return;
 const activation=updateActivation??=(async()=>{
  // A second tab, a minimized workout or an older app without this protocol
  // must be allowed to keep its current version and unsaved work.
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true}),ids=new Set(windows.map(client=>client.id));
  const safe=await Promise.all(windows.map(client=>new Promise(resolve=>{
   const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();resolve(false);},3000);
   channel.port1.onmessage=message=>{clearTimeout(timer);channel.port1.close();resolve(message.data?.safe===true);};
   try{client.postMessage({type:'MG_UPDATE_PREPARE'},[channel.port2]);}catch{clearTimeout(timer);channel.port1.close();resolve(false);}
  })));
  const current=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const approved=safe.every(Boolean)&&current.every(client=>ids.has(client.id));
  if(approved)await self.skipWaiting();
  else for(const client of windows)client.postMessage({type:'MG_UPDATE_RELEASE'});
  return approved;
 })().finally(()=>{updateActivation=null;});
 event.waitUntil(activation.then(approved=>event.ports?.[0]?.postMessage({activated:approved})));
});
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith('mg-coaching-public-')&&name!==CACHE)await caches.delete(name);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||!allowed.has(url.pathname))return;
 event.respondWith((async()=>{const cache=await caches.open(CACHE),cached=await cache.match(url.pathname),retry=url.searchParams.has('mg-interface');if(cached&&!retry)return cached;const response=await fetch(request,retry?{cache:'reload'}:undefined);if(response.ok&&!response.headers.get('Set-Cookie')&&!retry)await cache.put(url.pathname,response.clone());return response;})());
});
self.addEventListener('push',event=>event.waitUntil((async()=>{
 let payload={};try{payload=event.data?.json()||{};}catch{}
 const language=String(payload.language||'en').toLowerCase().split('-')[0],words=Object.hasOwn(pushWords,language)?pushWords[language]:pushWords.en;
 const stale=Number.isFinite(payload.expiresAt)&&payload.expiresAt<Date.now();let url;try{url=new URL(payload.url||'/#view=updates',self.location.origin);}catch{url=new URL('/#view=updates',self.location.origin);}const safeURL=url.origin===self.location.origin?url.href:new URL('/#view=updates',self.location.origin).href;
 await self.registration.showNotification(stale?words[0]:String(payload.title||words[0]).slice(0,120),{
  body:stale?words[1]:String(payload.body||words[2]).slice(0,400),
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
