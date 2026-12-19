import {createGuidePractice} from './guide-practice.js';
const html=document.documentElement;let theme='black';try{theme=localStorage.getItem('mg_guide_preview_theme')||'black';localStorage.setItem('mg_app_theme',theme);}catch{}
window.CoachingTheme={set:value=>{html.dataset.theme=value;html.style.colorScheme=value;}};html.dataset.appTheme=theme;window.CoachingTheme.set(theme==='black'?'dark':theme);
const preview=createGuidePractice({name:'Alex Example'});preview.data.profile.clientId='guide-motion-intro-v4';
const menuPreview=new URLSearchParams(location.search).get('preview')==='menu';if(menuPreview)history.replaceState(null,'',location.pathname+location.search+'#view=home');
const json=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
globalThis.fetch=async(resource,options={})=>{const url=String(resource?.url||resource);if(url.includes('/api/onboarding/client/')){const action=url.split('/api/onboarding/client/')[1].split(/[?#]/)[0];try{return json(await preview.request(action,JSON.parse(options.body||'{}')));}catch(error){return new Response(JSON.stringify({message:error.message}),{status:400,headers:{'Content-Type':'application/json'}});}}if(/\.json(?:\?|$)/.test(url))return json({foods:preview.foods});throw new Error('The preview does not contact external services.');};
const {appGuides}=await import('./client.js');const {applyAppTheme}=await import('./app-controls.js');applyAppTheme(theme,{persist:false});
const review=document.querySelector('[data-guide-review]');
function syncReview(){const host=document.querySelector('.app-guide-layer')||[...document.querySelectorAll('dialog[open]')].at(-1)||document.body;if(review.parentElement!==host)host.append(review);}
new MutationObserver(syncReview).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});syncReview();
review.querySelector('[data-replay-welcome]').onclick=()=>appGuides.restartWelcome();review.querySelector('[data-open-guides]').onclick=()=>appGuides.open();
const range=review.querySelector('[data-guide-shade]'),output=review.querySelector('[data-guide-shade-output]');range.oninput=event=>{const value=Number(event.target.value);appGuides.setShade(value/100);output.value=value+'%';};
const select=review.querySelector('[data-guide-theme]');select.value=theme;select.onchange=event=>{theme=event.target.value;applyAppTheme(theme);try{localStorage.setItem('mg_guide_preview_theme',theme);}catch{}};
if(menuPreview){const watch=new MutationObserver(()=>{const anchor=document.querySelector('[data-guide=home-menu-button]');if(anchor){watch.disconnect();anchor.click();}});watch.observe(document.querySelector('#portal'),{childList:true,subtree:true});const anchor=document.querySelector('[data-guide=home-menu-button]');if(anchor){watch.disconnect();anchor.click();}}
