(() => {
 'use strict';
 const root=document.documentElement,reduced=matchMedia('(prefers-reduced-motion: reduce)'),key='mg_public_page_transition';
 const canonical=pathname=>pathname.replace(/index\.html$/,'').replace(/\.html$/,'').replace(/\/$/,'')||'/';
 const publicPaths=new Set(['/','/faq','/application','/privacy-policy','/legal-notice','/coaching-feedback']);
 let arrival=false,cover,animation,pending=null,running=null;
 try{const saved=JSON.parse(sessionStorage.getItem(key)||'null');sessionStorage.removeItem(key);arrival=!!saved&&Date.now()-saved.at<15000&&saved.path===canonical(location.pathname)&&saved.search===location.search;}catch{}
 // Retain compatibility with old transition links without writing new fragment markers.
 if(location.hash.startsWith('#_page-transition'))history.replaceState(history.state,'',location.pathname+location.search+location.hash.slice('#_page-transition'.length));
 if(arrival&&!reduced.matches)root.setAttribute('data-page-arriving','');
 const failSafe=setTimeout(()=>root.removeAttribute('data-page-arriving'),4000);
 function ensure(){if(cover)return cover;cover=document.createElement('div');cover.className='page-transition';cover.hidden=true;cover.setAttribute('aria-hidden','true');const mark=document.createElement('img');mark.src='/assets/mg-monogram.svg';mark.alt='';cover.append(mark);document.body.append(cover);return cover;}
 function reset(){animation?.cancel();animation=null;if(cover){cover.hidden=true;cover.style.opacity='0';}root.removeAttribute('data-page-arriving');pending=null;running=null;}
 async function fade(opacity,duration){const node=ensure();node.hidden=false;const from=Number(getComputedStyle(node).opacity);animation?.cancel();if(reduced.matches||!node.animate){node.style.opacity=String(opacity);return;}const active=node.animate([{opacity:from},{opacity}],{duration,easing:'ease-in-out',fill:'forwards'});animation=active;try{await active.finished;if(animation===active){node.style.opacity=String(opacity);active.cancel();animation=null;}}catch{}}
 function navigate(href){let target;try{target=new URL(href,location.href);}catch{return false;}if(target.origin!==location.origin||!['http:','https:'].includes(target.protocol)||!publicPaths.has(canonical(target.pathname)))return false;if(canonical(target.pathname)===canonical(location.pathname)&&target.search===location.search)return false;
  pending=target;
  if(reduced.matches||!document.body){location.assign(target.href);return true;}
  if(!running)running=(async()=>{await fade(1,320);const next=pending;if(!next)return;try{sessionStorage.setItem(key,JSON.stringify({path:canonical(next.pathname),search:next.search,at:Date.now()}));}catch{}location.assign(next.href);})();
  return true;
 }
 window.CoachPageTransition={navigate};
 document.addEventListener('click',event=>{if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;const link=event.target instanceof Element&&event.target.closest('a[href]');if(!link||link.hasAttribute('download')||link.target&&link.target!=='_self')return;let target;try{target=new URL(link.href);}catch{return;}if(canonical(target.pathname)===canonical(location.pathname)&&target.search===location.search)return;if(target.origin===location.origin&&publicPaths.has(canonical(target.pathname))){event.preventDefault();navigate(target.href);}});
 document.addEventListener('DOMContentLoaded',()=>{clearTimeout(failSafe);if(arrival&&!reduced.matches){const node=ensure();node.style.opacity='1';node.hidden=false;root.removeAttribute('data-page-arriving');void fade(0,700).then(()=>{node.hidden=true;});}else reset();},{once:true});
 window.addEventListener('pageshow',event=>{if(event.persisted)reset();});
})();
