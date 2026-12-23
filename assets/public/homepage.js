(function homepageRuntime(){
 'use strict';
 const $=s=>document.querySelector(s);
 let active=false,lastY=scrollY,headerReturned=false;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)'),header=$('#site-header');
 const send=()=>{};
 const areaIds=['hero','offer','about','start','faq','footer'];
 function currentArea(){const y=scrollY+innerHeight*.34;return [...areaIds].reverse().find(id=>document.getElementById(id)?.offsetTop<=y)||'hero';}
 function go(id,smooth=false){const el=document.getElementById(id);if(!el)return;window.scrollTo({top:Math.max(0,el.getBoundingClientRect().top+scrollY-(id==='hero'?header.offsetHeight:header.offsetHeight+15)),behavior:smooth&&!reduced.matches?'smooth':'instant'});send({type:'area',area:id});}
 function returnHeader(){if(!active||headerReturned)return;headerReturned=true;header.classList.remove('mg-header-away');header.classList.add('mg-header-return');header.inert=false;}
 window.addEventListener('scroll',()=>{if(scrollY>lastY)returnHeader();lastY=scrollY;send({type:'area',area:currentArea()});},{passive:true});
 window.addEventListener('message',e=>{if(e.source!==parent||e.data?.channel!=='mg-offer-alternatives')return;if(e.data.type==='go')go(e.data.area,!!e.data.smooth);});
 document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(a&&!a.hasAttribute('data-home-section')){const id=a.getAttribute('href').slice(1);if(areaIds.includes(id)){e.preventDefault();go(id,true);}}});
 function begin(){active=true;headerReturned=false;lastY=scrollY;document.body.classList.add('hero-started');$('#hero').classList.add('running');$('#hero-idle').hidden=true;$('#experience').hidden=false;header.classList.remove('mg-header-return');header.classList.add('mg-header-away');header.inert=true;requestAnimationFrame(()=>$('#hero-coming-soon').focus({preventScroll:true}));}
 $('#begin').addEventListener('click',begin);
 $('#close-dialog')?.addEventListener('click',()=>$('#coming-dialog').close());
 const poster=window.COACHING_SITE?.heroPoster,videoSource=window.COACHING_SITE?.heroVideo;if(poster)$('#hero').style.backgroundImage='url('+JSON.stringify(poster)+')';if(videoSource){const video=document.createElement('video');Object.assign(video,{src:videoSource,autoplay:!reduced.matches,muted:true,loop:true,playsInline:true});video.className='configured-hero-video';video.poster=poster||'';$('#hero').prepend(video);}
 send({type:'ready'});
}
)();
