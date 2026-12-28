// Browser source is data, never a serialized server function. Bundlers may
// otherwise add helpers outside the function that are absent from the HTML.
export const interfaceBootstrapSource=String.raw`async function bootInterface(entry,{loadModule=url=>import(url)}={}){
 const root=document.documentElement,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));let loadedModule=null;root.dataset.mgInterfaceManaged='true';
 const words={en:'Close the application, then open it again.',de:'Schließe die Anwendung und öffne sie erneut.',fr:'Ferme l’application, puis ouvre-la à nouveau.',sr:'Zatvori aplikaciju, pa je ponovo otvori.'};
 function fallback(){
  root.dataset.mgInterfaceFailed='true';const page=document.createElement('main');page.setAttribute('role','alert');
  let language=root.lang;try{language=localStorage.getItem('mg-language')||localStorage.getItem('mg_app_language')||language;}catch{}
  page.textContent=words[String(language).split('-')[0]]||words.en;
  page.style.position='fixed';page.style.inset='0';page.style.display='grid';page.style.placeItems='center';page.style.padding='28px';page.style.background='#000';page.style.color='#fff';page.style.font='18px system-ui';page.style.textAlign='center';page.style.zIndex='2147483647';document.body.replaceChildren(page);
 }
 function limit(work,ms){let timer;return Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Interface load timed out')),ms);})]).finally(()=>clearTimeout(timer));}
 async function styles(attempt){
  await Promise.all([...document.querySelectorAll('link[rel=stylesheet]')].map(async original=>{
   if(original.sheet)return;
   const link=attempt?original.cloneNode():original;
   if(attempt){const url=new URL(original.href);url.searchParams.set('mg-interface',String(attempt));link.href=url.href;}
   await limit(new Promise((resolve,reject)=>{link.onload=resolve;link.onerror=reject;if(attempt)original.replaceWith(link);}),8000);
  }));
 }
 if(document.readyState==='loading')await new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}));
 if(root.hasAttribute('data-mg-administrator')||/^\/(?:admin(?:\/|$)|onboarding\/admin(?:\/|$))/.test(location.pathname))for(const href of ['/assets/admin/design/styles.css','/assets/admin/design/workflows.css','/assets/admin/design/workspace.css','/assets/admin/workspace.css','/assets/admin/reminders.css','/assets/admin/coach-workspace.css','/assets/admin/applications.css','/assets/planner/nutrition/nutrition.css','/assets/planner/nutrition/addendum.css','/assets/admin/audit-workspace.css','/assets/admin/design-fidelity.css','/assets/admin/workspace-layout.css']){if(!document.querySelector('link[href="'+href+'"]')){const link=document.createElement('link');link.rel='stylesheet';link.href=href;document.head.append(link);}}
 for(let attempt=0;attempt<=5;attempt++){
  if(attempt)await wait([500,1000,2000,4000,8000][attempt-1]);
  try{
   const url=new URL(entry,location.origin);if(attempt)url.searchParams.set('mg-interface',String(attempt));
   const [module]=await Promise.all([loadedModule?Promise.resolve(loadedModule):limit(loadModule(url.href),8000).then(value=>{loadedModule=value;return value;}),styles(attempt)]);
   // Data requests handle their own failures and do not reject this startup.
   await module.startInterface();return;
  }catch(error){/* Retry interface initialization, never a submitted form. */}
 }
 fallback();
}`;
