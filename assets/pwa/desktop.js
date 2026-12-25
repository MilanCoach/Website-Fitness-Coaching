import {nutritionText as _mgText, nutritionMessage as _mgFormat} from '../planner/nutrition/locale.js';
const frameId='mg-desktop-app';

// Only our same-origin host participates in navigation and URL synchronization.
export function desktopFrameParent(win=window){
 try{
  if(win.parent!==win&&win.frameElement?.id===frameId&&win.parent.location.origin===win.location.origin)return win.parent;
 }catch{}
 return null;
}

export function mountDesktopApp(win=window){
 const doc=win.document,root=doc.querySelector('#portal'),frame=doc.createElement('iframe');
 frame.id=frameId;frame.className='desktop-app-frame';frame.title=_mgText("MG Coaching");
 frame.setAttribute('allow','publickey-credentials-get; publickey-credentials-create; fullscreen');
 frame.referrerPolicy='no-referrer';
 frame.src=win.location.href;
 doc.documentElement.classList.add('mg-desktop-host');
 doc.body.classList.remove('mg-client');doc.body.classList.add('mg-desktop');
 root.className='desktop-app-shell';root.replaceChildren(frame);
 return frame;
}

export function navigateAppPage(url,win=window){
 (desktopFrameParent(win)||win).location.assign(url);
}

export function connectDesktopFrame(win=window){
 const host=desktopFrameParent(win);
 if(!host)return ()=>{};
 const doc=win.document;
 const sync=()=>{
  // In particular, consume setup links in both address bars after registration.
  if(host.location.href!==win.location.href)host.history.replaceState(host.history.state,'',win.location.href);
  host.document.documentElement.lang=doc.documentElement.lang;
  host.document.title=doc.title;
 };
 const originals=new Map();
 for(const name of ['pushState','replaceState']){
  const original=win.history[name];originals.set(name,original);
  win.history[name]=function(...args){const result=original.apply(this,args);sync();return result;};
 }
 const leave=event=>{
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const link=event.target.closest?.('a[href]');
  if(!link||link.hasAttribute('download')||link.target&&link.target!=='_self')return;
  const url=new URL(link.href,win.location.href);
  if(!['http:','https:'].includes(url.protocol))return;
  if(url.origin===win.location.origin&&url.pathname===win.location.pathname&&url.search===win.location.search&&url.hash)return;
  event.preventDefault();navigateAppPage(url.href,win);
 };
 for(const name of ['hashchange','popstate','mg:languagechange'])win.addEventListener(name,sync);
 doc.addEventListener('click',leave);
 sync();
 return ()=>{
  for(const [name,original]of originals)win.history[name]=original;
  for(const name of ['hashchange','popstate','mg:languagechange'])win.removeEventListener(name,sync);
  doc.removeEventListener('click',leave);
 };
}
