import {getLanguage} from '../i18n/core.js';
import {bindOnboardingLanguage} from './i18n.js';
export async function loadDocumentStyle(href){
 let link=[...document.querySelectorAll('link[rel=stylesheet]')].find(l=>l.getAttribute('href')===href);
 if(link?.sheet)return;
 await new Promise((resolve,reject)=>{if(!link){link=document.createElement('link');link.rel='stylesheet';link.href=href;document.head.append(link);}link.addEventListener('load',resolve,{once:true});link.addEventListener('error',()=>reject(new Error('Document styles unavailable')),{once:true});});
}
let previousHeader=null,previousSkip=null;
export function prepareDocumentHost(app,kind){
 document.body.dataset.document=kind;document.documentElement.style.removeProperty('color-scheme');
 previousHeader=document.querySelector('body>.topbar')||previousHeader;previousSkip=document.querySelector('body>.skip')||previousSkip;
 previousHeader?.remove();previousSkip?.remove();
 for(const link of document.querySelectorAll('link[rel=stylesheet]'))link.disabled=!(link.getAttribute('href')||'').endsWith('/'+kind+'-design.css')&&!(link.getAttribute('href')||'').endsWith('/colour-system.css');
 if(app.parentElement?.id==='main')app.parentElement.replaceWith(app);
 app.removeAttribute('aria-live');
}
export function restoreDocumentHost(app){
 delete document.body.dataset.document;delete document.body.dataset.mode;delete document.body.dataset.editableReview;
 for(const link of document.querySelectorAll('link[rel=stylesheet]'))link.disabled=/\/(?:contract|questionnaire)-design\.css$/.test(link.getAttribute('href')||'');
 if(previousHeader&&!previousHeader.isConnected)document.body.insertBefore(previousHeader,app);
 if(previousSkip&&!previousSkip.isConnected)document.body.insertBefore(previousSkip,previousHeader||app);
 if(app.parentElement===document.body){const main=document.createElement('main');main.id='main';main.tabIndex=-1;app.replaceWith(main);main.append(app);}
 if(!['light','dark'].includes(document.documentElement.dataset.theme))window.CoachingTheme?.set('dark');
 app.setAttribute('aria-live','polite');
}
export function createDocumentLifecycle(){
 const controller=new AbortController(),observers=[],frames=new Set();
 const listen=(target,type,callback,options={})=>target.addEventListener(type,callback,{...(typeof options==='boolean'?{capture:options}:options),signal:controller.signal});
 const observer=Type=>callback=>{const instance=new Type((...args)=>{if(!controller.signal.aborted)callback(...args);});observers.push(instance);return instance;};
 const raf=callback=>{const id=requestAnimationFrame(stamp=>{frames.delete(id);if(!controller.signal.aborted)callback(stamp);});frames.add(id);return id;};
 return {listen,raf,observeMutation:observer(MutationObserver),observeResize:observer(ResizeObserver),cleanup(){controller.abort();for(const o of observers)o.disconnect();for(const id of frames)cancelAnimationFrame(id);}};
}
export function documentChrome({themeButton,menu,themeSelect,languageSelect,setLanguage,lifecycle}){
 const listen=lifecycle?.listen||((target,...args)=>target.addEventListener(...args));
 const trigger=document.getElementById(themeButton),panel=document.getElementById(menu),theme=document.getElementById(themeSelect),language=document.getElementById(languageSelect),system=matchMedia('(prefers-color-scheme:dark)');
 let preference='light';try{preference=localStorage.getItem('mg-questionnaire-theme')||localStorage.getItem('mg-theme')||'light';}catch{}
 if(!['light','dark','oled','system'].includes(preference))preference='light';
 const close=()=>{panel.hidden=true;trigger.setAttribute('aria-expanded','false');};
 const apply=value=>{preference=value;document.documentElement.dataset.theme=value==='system'?(system.matches?'dark':'light'):value;theme.value=value;try{localStorage.setItem('mg-questionnaire-theme',value);localStorage.setItem('mg-theme',value);}catch{}};
 trigger.addEventListener('click',()=>{const opening=panel.hidden;panel.hidden=!opening;trigger.setAttribute('aria-expanded',String(opening));});
 trigger.addEventListener('keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();panel.hidden=false;trigger.setAttribute('aria-expanded','true');theme.focus();}});
 listen(document,'click',event=>{if(!event.target.closest('.document-menu-control'))close();});
 listen(document,'keydown',event=>{if(event.key==='Escape'&&!panel.hidden){close();trigger.focus();}});
 theme.addEventListener('change',()=>apply(theme.value));listen(system,'change',()=>{if(preference==='system')apply('system');});
 bindOnboardingLanguage(language,{lifecycle,onChange:setLanguage});language.value=window.MGQuestionnaireI18n?.language||getLanguage();apply(preference);close();
}
