// Updates switch the whole app together. Never persist credentials, form values
// or private drafts here: their existing owners decide when a reload is safe.
let applicationGuard=()=>true,applicationUpdater=null;
const updaterKey=Symbol.for('mg-coaching-pwa-updater');
export function setPWAUpdateGuard(guard){applicationGuard=guard;}
export function startPWAUpdates(options={}){
 return applicationUpdater??=createPWAUpdater({canReload:()=>applicationGuard(),...options});
}

export function createPWAUpdater({win=window,canReload=()=>false,ready=false,idleMs=15000,checkMs=300000,retryMs=15000,minCheckMs=30000,reload=()=>win.location.reload()}={}){
 const doc=win.document,service=win.navigator.serviceWorker,listeners=[];
 let registration=null,controller=service?.controller,disposed=false,checking=false,applying=false,reloading=false,changed=false,lastActivity=Date.now(),lastCheck=0,locked=false,wasInert=false,unlockTimer=null;
 const listen=(target,type,fn,options)=>{target.addEventListener(type,fn,options);listeners.push(()=>target.removeEventListener(type,fn,options));};
 const online=()=>win.navigator.onLine!==false;
 function release(){clearTimeout(unlockTimer);if(locked){doc.documentElement.inert=wasInert;locked=false;}}
 async function safe(){
  if(disposed||!ready||!online()||Date.now()-lastActivity<idleMs)return false;
  if(doc.querySelector('dialog[open],input[type=file]')&&[...doc.querySelectorAll('dialog[open],input[type=file]')].some(node=>node.localName==='dialog'||node.files?.length))return false;
  if(doc.activeElement?.matches('input,textarea,select,[contenteditable=true],[role=textbox]'))return false;
  // The host may be idle while its desktop frame is still saving or editing.
  const frame=doc.getElementById('mg-desktop-app');
  if(frame){try{if(!await frame.contentWindow?.[updaterKey]?.isSafe())return false;}catch{return false;}}
  try{return await canReload()===true;}catch{return false;}
 }
 function lock(){
  if(!locked){wasInert=!!doc.documentElement.inert;doc.documentElement.inert=true;locked=true;}
  clearTimeout(unlockTimer);unlockTimer=setTimeout(release,12000);unlockTimer.unref?.();
 }
 async function reloadIfSafe(){
  if(!changed||reloading||!await safe()||reloading)return;
  // The desktop app has a same-origin frame. Only its outer window reloads;
  // the worker has already obtained permission from the frame as well.
  try{if(win.parent!==win&&win.frameElement?.id==='mg-desktop-app'&&win.parent.location.origin===win.location.origin)return;}catch{}
  reloading=true;lock();reload();
 }
 async function apply(){
  if(disposed||applying||reloading||!online()||doc.hidden)return;
  applying=true;
  try{
   if(changed){await reloadIfSafe();return;}
   const waiting=registration?.waiting;if(!waiting||!await safe())return;
   await new Promise(resolve=>{
    const channel=new win.MessageChannel(),timer=setTimeout(()=>{channel.port1.close();resolve();},10000);timer.unref?.();
    channel.port1.onmessage=()=>{clearTimeout(timer);channel.port1.close();resolve();};
    try{waiting.postMessage({type:'MG_ACTIVATE_UPDATE'},[channel.port2]);}catch{clearTimeout(timer);channel.port1.close();resolve();}
   });
  }catch{/* Retry later if the worker was replaced while asking it to activate. */}
  finally{applying=false;}
 }
 function watch(worker){
  if(!worker)return;
  listen(worker,'statechange',()=>{if(worker.state==='installed')void apply();});
 }
 async function check({force=false}={}){
  if(disposed||checking||!registration||!online()||doc.hidden)return;
  if(!force&&Date.now()-lastCheck<minCheckMs){void apply();return;}
  checking=true;lastCheck=Date.now();
  try{await registration.update();}catch{/* Keep the complete installed version. */}
  finally{checking=false;void apply();}
 }
 const initialized=(async()=>{
  if(!service)return;
  listen(service,'message',event=>{
   const type=event.data?.type;
   if(!registration||event.source!==registration.waiting)return;
   if(type==='MG_UPDATE_RELEASE'){release();return;}
   if(type!=='MG_UPDATE_PREPARE'||!event.ports?.[0])return;
   void safe().then(value=>{if(value)lock();event.ports[0].postMessage({safe:value});event.ports[0].close();});
  });
  listen(service,'controllerchange',()=>{
   const previous=controller;controller=service.controller;
   if(!previous||previous===controller)return; // Initial offline installation.
   changed=true;void reloadIfSafe().finally(()=>{if(!reloading)release();});
  });
  for(const name of ['pointerdown','keydown','input','wheel','touchstart'])listen(doc,name,()=>{lastActivity=Date.now();},{passive:true});
  listen(doc,'visibilitychange',()=>{if(!doc.hidden)void check();});
  for(const name of ['focus','pageshow'])listen(win,name,()=>void check());
  listen(win,'online',()=>void check({force:true}));
  try{
   registration=await service.register('/sw.js',{scope:'/',updateViaCache:'none'});
   if(disposed)return;
   listen(registration,'updatefound',()=>watch(registration.installing));watch(registration.installing);
   await check({force:true});
  }catch{/* Online use remains available if offline files cannot be installed. */}
 })();
 const checkTimer=setInterval(()=>void check(),checkMs),retryTimer=setInterval(()=>void apply(),retryMs);checkTimer.unref?.();retryTimer.unref?.();
 const handle={initialized,check,apply,isSafe:safe,setReady(value=true){ready=value;return apply();},dispose(){disposed=true;clearInterval(checkTimer);clearInterval(retryTimer);release();for(const remove of listeners)remove();if(win[updaterKey]===handle)delete win[updaterKey];}};
 win[updaterKey]=handle;return handle;
}
