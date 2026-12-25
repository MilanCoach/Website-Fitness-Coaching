import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './nutrition/locale.js';
import {getLanguage,setLanguage,normalizeLanguage,subscribeLanguage} from '../i18n/core.js';
import {e,p,button,panel,selectField,safe} from './ui.js';
import {icon} from './icons.js';
import {appText,interfaceLanguages} from './app-locale.js';
let mode='system',language=getLanguage();
try{mode=localStorage.getItem('mg_app_theme')||'system';}catch{}
subscribeLanguage(value=>{language=value;});
const device=globalThis.window?.matchMedia?.('(prefers-color-scheme: dark)');
export const themeMode=()=>mode;
export const unlockLanguage=()=>getLanguage();
export function rememberLanguage(value){language=normalizeLanguage(value);setLanguage(language);}
export function applyAppTheme(value,{persist=true}={}){
 mode=['system','light','dark','black'].includes(value)?value:'system';
 const resolved=mode==='system'?(device?.matches?'dark':'light'):mode==='black'?'dark':mode;
 document.documentElement.dataset.appTheme=mode;window.CoachingTheme?.set(resolved);
 document.querySelector('meta[name=theme-color]')?.setAttribute('content',mode==='black'?'#000000':resolved==='dark'?'#111111':'#f7f8fa');
 if(persist)try{localStorage.setItem('mg_app_theme',mode);}catch{}
}
device?.addEventListener('change',()=>{if(mode==='system')applyAppTheme('system',{persist:false});});
if(globalThis.document)applyAppTheme(mode,{persist:false});
export function contactSelector(lang='en'){
 const t=key=>appText(lang,key);
 return panel(t('contact'),body=>body.append(e('a',{href:'https://wa.me/4915204380224',target:'_blank',rel:'noopener noreferrer',class:'app-contact-option'},icon('whatsapp'),e('span',{},'WhatsApp'),icon('chevron')),e('a',{href:'mailto:info@milangrubor.com',class:'app-contact-option'},icon('mail'),e('span',{},t('email')),icon('chevron'))));
}
export function contractActions(lang='en',{compact=false}={}){
 const t=key=>appText(lang,key);return e('nav',{class:'portal-login-footer app-contract-actions','aria-label':_mgText("Contract options")},e('a',{href:'/cancel?lang='+encodeURIComponent(lang),class:'button secondary',...(compact?{'aria-label':t('cancelContract')}:{})},t(compact?'cancelShort':'cancelContract')),e('a',{href:'/cancel?lang='+encodeURIComponent(lang)+'#withdraw',class:'button secondary',...(compact?{'aria-label':t('withdrawContract')}:{})},t(compact?'withdrawShort':'withdrawContract')));
}
export function loginScreen({onUnlock,onRefresh,message=''}={}){
 const lang=unlockLanguage(),action=button(appText(lang,'unlock'),safe(onUnlock),'app-login-unlock'),notice=p(message,'app-login-notice');notice.hidden=!message;
 const screen=e('section',{class:'portal-login app-login-screen','aria-label':appText(lang,'unlockTitle')},
  e('header',{class:'app-login-header'},e('span',{class:'monogram',role:'img','aria-label':_mgText("MG Coaching")}),unlockMenu(onRefresh)),
  e('div',{class:'app-login-content'},notice,action,button(appText(lang,'cantSignIn'),()=>contactSelector(lang),'quiet app-login-secondary app-login-help')),
  contractActions(lang,{compact:true}));
 return {screen,action};
}
export function unlockMenu(refresh=()=>{}){
 const t=key=>appText(language,key),menu=e('details',{class:'app-unlock-menu'}),summary=e('summary',{'aria-label':t('settings')},icon('unlock-menu'));
 let timer;
 const choose=value=>{if(normalizeLanguage(value)===getLanguage())return;rememberLanguage(value);clearTimeout(timer);timer=setTimeout(async()=>{
  if(!menu.isConnected)return;const host=menu.closest('#pwa-cover')||document.querySelector('#portal'),overlay=e('div',{class:'app-language-overlay',role:'status'},e('span',{class:'app-spinner','aria-hidden':'true'}),p(t('switching')));if(host)host.inert=true;document.body.append(overlay);
  try{await new Promise(resolve=>setTimeout(resolve,250));await refresh();}finally{if(host)host.inert=false;overlay.remove();}
 },2000);};
 menu.append(summary,e('div',{class:'app-unlock-options'},selectField(t('appearance'),mode,['system','light','dark','black'].map(value=>[value,t(value)]),applyAppTheme),selectField(t('interface'),language,interfaceLanguages,choose)));return menu;
}
export function settingsRow(label,onClick,{name,detail='',className=''}={}){
 const node=e('button',{type:'button',class:'app-settings-row '+className,onclick:onClick},name?icon(name):null,e('span',{class:'app-row-label'},label),detail?e('small',{},detail):null,icon('chevron'));return node;
}
export function nestedHeading(content,{title,trail=[],back,onTrail=()=>{}}){
 if(trail.length)content.append(e('nav',{class:'app-breadcrumb','aria-label':_mgText("Breadcrumb")},trail.map((label,i)=>e('span',{},i?e('span',{'aria-hidden':'true'},' › '):null,e('button',{type:'button',onclick:()=>onTrail(i)},label)))));
 const buttonNode=e('button',{type:'button',class:'app-back-icon','aria-label':appText(language,'back'),onclick:back},icon('back'));content.append(e('div',{class:'app-page-heading'},buttonNode,e('h1',{},title)));
}
export function installKeyboardLayout(){
 const viewport=window.visualViewport;
 const resize=()=>{const keyboard=viewport?Math.max(0,window.innerHeight-viewport.height):0,style=document.documentElement.style;style.setProperty('--app-keyboard',keyboard+'px');style.setProperty('--app-viewport-height',(viewport?.height||window.innerHeight)+'px');style.setProperty('--app-viewport-top',(viewport?.offsetTop||0)+'px');document.documentElement.classList.toggle('app-keyboard-open',keyboard>100);};
 viewport?.addEventListener('resize',resize);viewport?.addEventListener('scroll',resize);resize();
 document.addEventListener('focusin',event=>{if(!event.target.matches?.('input,textarea,select'))return;setTimeout(()=>{if(document.activeElement!==event.target)return;const rect=event.target.getBoundingClientRect(),bottom=(viewport?.height||window.innerHeight)+(viewport?.offsetTop||0);if(rect.bottom>bottom-24||rect.top<24)event.target.scrollIntoView({block:'center',behavior:'smooth'});},300);});
}
