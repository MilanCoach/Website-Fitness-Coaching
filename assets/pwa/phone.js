import {getLanguage,setLanguage} from '../i18n/core.js';
import {pwaText as pt} from './locale.js';
// Device policy, independent of viewport width and orientation.
export function isPhone(userAgent='',{mobile=null,maxTouchPoints=0}={}){
 if(/iPad|Tablet|Kindle|Silk|PlayBook|Nexus (?:7|9|10)|SM-T\w*/i.test(userAgent)||/Macintosh/i.test(userAgent)&&maxTouchPoints>1)return false;
 if(/Android/i.test(userAgent))return /Mobile/i.test(userAgent);
 if(/iPhone|iPod|Windows Phone/i.test(userAgent))return true;
 return mobile===true&&!/Macintosh|Windows NT|CrOS|X11/i.test(userAgent);
}
export function phoneLanding(website='https://milangrubor.com'){
 const language=setLanguage(getLanguage(),{persist:false,updateUrl:false,notify:false});
 const root=document.querySelector('#portal')||document.body;
 root.replaceChildren();const section=document.createElement('section');section.className='portal-login mobile-only';
 const title=document.createElement('h1');title.textContent=pt("Available only on mobile devices");
 const text=document.createElement('p');text.textContent=pt("Open MG Coaching on your phone to access your coaching app.");
 const nav=document.createElement('nav');nav.className='portal-login-footer';nav.setAttribute('aria-label',pt("Contract options"));
 for(const [label,path]of [[pt("Cancel contract"),'/cancel'],[pt("Withdraw from contract"),'/cancel#withdraw']]){const link=document.createElement('a');link.textContent=label;const url=new URL(website+path);url.searchParams.set('lang',language);link.href=url.href;link.className='button secondary';nav.append(link);}
 section.append(title,text,nav);root.append(section);document.title=pt("Mobile devices only | MG Coaching");
}
