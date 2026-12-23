(function homepageRuntime(){
 'use strict';
 const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
 let active=false,side='client',scene='weight',weight=81.6,kg=45,reps=12,lastY=scrollY,headerReturned=false;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)'),header=$('#site-header');
 const send=()=>{};
 const areaIds=['hero','offer','about','start','faq','footer'];
 function currentArea(){const y=scrollY+innerHeight*.34;return [...areaIds].reverse().find(id=>document.getElementById(id)?.offsetTop<=y)||'hero';}
 function go(id,smooth=false){const el=document.getElementById(id);if(!el)return;window.scrollTo({top:Math.max(0,el.getBoundingClientRect().top+scrollY-(id==='hero'?header.offsetHeight:header.offsetHeight+15)),behavior:smooth&&!reduced.matches?'smooth':'instant'});send({type:'area',area:id});}
 function returnHeader(){if(!active||headerReturned)return;headerReturned=true;header.classList.remove('mg-header-away');header.classList.add('mg-header-return');header.inert=false;}
 window.addEventListener('scroll',()=>{if(scrollY>lastY)returnHeader();lastY=scrollY;send({type:'area',area:currentArea()});},{passive:true});
 window.addEventListener('message',e=>{if(e.source!==parent||e.data?.channel!=='mg-offer-alternatives')return;if(e.data.type==='go')go(e.data.area,!!e.data.smooth);});
 document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(a&&!a.hasAttribute('data-home-section')){const id=a.getAttribute('href').slice(1);if(areaIds.includes(id)){e.preventDefault();go(id,true);}}});
 const brands='<div class="app-brand"><strong>MG Coaching</strong><span>Today</span></div>';
 function renderApp(){
  if(scene==='weight')$('#phone-content').innerHTML=brands+`<h3 class="app-title">Log your weight.</h3><p class="app-copy">A small part of your day.</p><form id="sample-weight" novalidate><label class="app-label" for="sample-weight-value">Today’s weight</label><div class="app-weight"><input id="sample-weight-value" name="weight" type="number" step="0.1" inputmode="decimal" aria-label="Sample weight" value="${weight.toFixed(1)}"><span>kg</span></div><button class="app-primary" type="submit">Save weight</button></form><p class="app-small">Save the example to see Milan’s side.</p>`;
  else if(scene==='training')$('#phone-content').innerHTML=brands+`<h3 class="app-title">Butterfly.</h3><p class="app-copy">3 sets · 10–12 reps</p><form id="sample-training" novalidate><div class="app-set"><label>kg<input name="kg" type="number" step="0.5" aria-label="Sample exercise weight" value="${kg}"></label><label>Reps<input name="reps" type="number" step="1" aria-label="Sample repetitions" value="${reps}"></label></div><button class="app-primary" type="submit">Complete set</button></form><p class="app-small">Record the example to see Milan’s side.</p>`;
  else $('#phone-content').innerHTML=brands+'<h3 class="app-title">Ask Milan.</h3><p class="app-copy">Something on your mind?</p><button class="app-question" data-sample-question>Can we change this exercise?</button><button class="app-question" data-sample-question>Can we make meals quicker?</button><p class="app-small">Choose a question to see Milan’s side.</p>';
  $('#phone-content').scrollTop=0;
 }
 function fit(){const hero=$('#hero'),h=hero.clientHeight,w=hero.clientWidth,mobile=w<761;const phoneHeight=mobile?Math.max(300,Math.min(620,h-270)):Math.min(630,h-160);const s=phoneHeight/1135,cx=mobile?w*.53:w*.75,top=mobile?185:55;$('#scene-plane').style.transform=`matrix(${s},0,0,${s},${cx-574*s},${top-434*s})`;}
 function setSide(value){side=value;document.body.dataset.side=value;const coach=value==='coach';$('#coach-scene').hidden=!coach;$('#client-scene').inert=coach;$('#client-scene').setAttribute('aria-hidden',String(coach));$('#experience-copy').innerHTML=coach?'<p>Milan’s side</p><h2>The other side<br>of your coaching.</h2><span>Video coming soon.</span>':'<p>Your side</p><h2>A small part<br>of your day.</h2><span>Try the phone.</span>';$('#switch-side').textContent=coach?'Back to your side':'See Milan’s side';}
 function begin(){active=true;headerReturned=false;lastY=scrollY;document.body.classList.add('hero-started');$('#hero').classList.add('running');$('#hero-idle').hidden=true;$('#experience').hidden=false;setSide('client');renderApp();header.classList.remove('mg-header-return');header.classList.add('mg-header-away');header.inert=true;fit();requestAnimationFrame(()=>$('#switch-side').focus({preventScroll:true}));}
 $('#begin').addEventListener('click',begin);
 $('#switch-side').addEventListener('click',()=>setSide(side==='client'?'coach':'client'));
 $$('[data-scene]').forEach(button=>button.addEventListener('click',()=>{scene=button.dataset.scene;$$('[data-scene]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));setSide('client');renderApp();}));
 $('#phone-content').addEventListener('submit',e=>{e.preventDefault();const fd=new FormData(e.target);if(e.target.id==='sample-weight'){const n=Number(fd.get('weight'));if(Number.isFinite(n)&&n>0)weight=Math.round(n*10)/10;}else if(e.target.id==='sample-training'){kg=Number(fd.get('kg'))||kg;reps=Number(fd.get('reps'))||reps;}else return;setSide('coach');$('#switch-side').focus({preventScroll:true});});
 $('#phone-content').addEventListener('click',e=>{if(e.target.closest('[data-sample-question]')){setSide('coach');$('#switch-side').focus({preventScroll:true});}});
 $('#close-dialog')?.addEventListener('click',()=>$('#coming-dialog').close());
 new ResizeObserver(fit).observe($('#hero'));
 const poster=window.COACHING_SITE?.heroPoster,videoSource=window.COACHING_SITE?.heroVideo;if(poster)$('#hero').style.backgroundImage='url('+JSON.stringify(poster)+')';if(videoSource){const video=document.createElement('video');Object.assign(video,{src:videoSource,autoplay:!reduced.matches,muted:true,loop:true,playsInline:true});video.className='configured-hero-video';video.poster=poster||'';$('#hero').prepend(video);}
 if(document.fonts)document.fonts.ready.then(fit);else fit();
 send({type:'ready'});
}
)();
