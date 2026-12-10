(()=>{
 let configuration,scriptPromise;
 const settings=()=>configuration||=fetch('/api/security-config',{cache:'no-store'}).then(response=>{if(!response.ok)throw new Error('Security verification is unavailable. Please try again.');return response.json();}).catch(error=>{configuration=null;throw error;});
 const load=()=>scriptPromise||=new Promise((resolve,reject)=>{if(window.turnstile){resolve();return;}const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.onload=resolve;script.onerror=()=>{scriptPromise=null;reject(new Error('The security check could not load. Check your connection and try again.'));};document.head.append(script);});
 async function prepare(){const config=await settings();if(config.siteKey)await load();}
 async function challenge(action,target){
  const config=await settings();if(!config.siteKey){configuration=null;throw new Error('The application is temporarily unavailable because its security check is not ready. Your details are kept here. Please contact info@milangrubor.com or try again later.');}await load();
  const slot=document.createElement('div');slot.className='turnstile-slot';slot.setAttribute('aria-label','Security verification');(target||document.querySelector('#contact-overlay:not([hidden]) [role=dialog]')||document.querySelector('main')||document.body).append(slot);
  return new Promise((resolve,reject)=>{let widget,finished=false;const finish=(error,token)=>{if(finished)return;finished=true;clearTimeout(timer);if(widget!==undefined)window.turnstile.remove(widget);slot.remove();error?reject(error):resolve(token);},timer=setTimeout(()=>finish(new Error('The security check timed out. Please try again.')),180000);widget=window.turnstile.render(slot,{sitekey:config.siteKey,action,theme:document.documentElement.dataset.theme||'auto',appearance:'interaction-only',execution:'execute',callback:token=>finish(null,token),'before-interactive-callback':()=>slot.scrollIntoView({block:'center',behavior:'smooth'}),'error-callback':()=>finish(new Error('Security verification failed. Please try again.')),'expired-callback':()=>finish(new Error('The security check expired. Please try again.'))});window.turnstile.execute(widget);});
 }
 // Prepare settings and the library on form intent. Tokens are still requested
 // separately for each actual action and are never cached or reused.
 let prepared=false;
 document.addEventListener('focusin',event=>{
  if(prepared||!event.target.closest?.('.application-card, #reschedule-editor'))return;
  prepared=true;prepare().catch(()=>{prepared=false;});
 });
 globalThis.CoachingTurnstile={challenge,prepare};
})();
