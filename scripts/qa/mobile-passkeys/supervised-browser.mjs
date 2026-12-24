import {randomUUID} from 'node:crypto';
export const runnerIdentity='mg-coaching-supervised-qa-mobile-passkeys-v4';

export async function connectQABrowser(chromium,{freshProfile=false,headless=false,endpoint='chrome',executablePath}={}){
 if(freshProfile){
  const browser=await chromium.launch({headless,handleSIGINT:false,handleSIGTERM:false,args:headless?[]:['--window-size=1440,950'],...(executablePath?{executablePath}:{channel:'chrome'})});
  return {browser,attached:false};
 }
 if(headless)throw new Error('Use --fresh-profile with --headless for isolated recorder checks. Your normal Chrome stays visible.');
 if(endpoint!=='chrome'){
  let url;try{url=new URL(endpoint);}catch{throw new Error('QA_CDP_ENDPOINT must be a loopback HTTP or WebSocket endpoint.');}
  if(!['http:','ws:'].includes(url.protocol)||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password)throw new Error('QA_CDP_ENDPOINT must be a loopback HTTP or WebSocket endpoint.');
 }
 try{
  const browser=await chromium.connectOverCDP(endpoint,{noDefaults:true,timeout:60000});
  return {browser,attached:true};
 }catch{
  throw new Error('Could not attach to your Chrome. Open your normal Chrome (144 or newer), visit chrome://inspect/#remote-debugging, enable "Allow remote debugging for this browser instance", then approve Chrome\'s connection prompt. Run this command again. No fresh profile was opened.');
 }
}

export async function createQATabs(browser,{existing=false,clientMobile=false}={}){
 const context=existing?browser.contexts()[0]:await browser.newContext({viewport:null,acceptDownloads:true});
 if(!context)throw new Error('Your Chrome did not expose its existing profile. No isolated context was created.');
 const tabs={control:await context.newPage()};
 const prefix='mg-qa-'+randomUUID()+'-';
 // Open ordinary tabs from the same window, rather than creating new windows.
 const openTab=async name=>{
  const opened=context.waitForEvent('page',{predicate:async page=>(await page.opener())===tabs.control});
  await tabs.control.evaluate(name=>{window.open('about:blank',name);},prefix+name);
  return await opened;
 };
 for(const name of ['admin','client','mail'])tabs[name]=await openTab(name);
 const network=await context.newCDPSession(tabs.client);
 await network.send('Network.enable');
 const sizes=new Map();
 return {context,tabs,openTab,async setWidth(page,width){
  if(!Object.values(tabs).includes(page))throw new Error('Viewport changes are limited to QA tabs.');
  if(![320,390,768,1440].includes(width))throw new Error('Unsupported viewport');
  let session=sizes.get(page);if(!session){session=await context.newCDPSession(page);sizes.set(page,session);}
  // Keep the session so cleanup clears the same override, without resizing Chrome.
  await session.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:page===tabs.client&&clientMobile?3:0,mobile:page===tabs.client&&clientMobile,dontSetVisibleSize:true});
 },async clientOffline(offline){
  await network.send('Network.emulateNetworkConditions',{offline,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 },async restore(){
  await network.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1}).catch(()=>{});
  await Promise.allSettled([...sizes.values()].map(async session=>{
   try{await session.send('Emulation.clearDeviceMetricsOverride');}finally{await session.detach();}
  }));
  sizes.clear();
  await network.detach().catch(()=>{});
 }};
}

export async function reserveControl(server,port,root,expected={}){
 if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('QA_CONTROL_PORT must be between 1024 and 65535.');
 const base='http://127.0.0.1:'+port;
 try{
  await new Promise((resolve,reject)=>{
   const error=e=>{server.off('listening',ready);reject(e);};
   const ready=()=>{server.off('error',error);resolve();};
   server.once('error',error);server.once('listening',ready);server.listen(port,'127.0.0.1');
  });
  return {started:true,base};
 }catch(error){
  if(error.code!=='EADDRINUSE')throw error;
  let state;
  try{
   const response=await fetch(base+'/api/session',{signal:AbortSignal.timeout(2000)});
   if(response.ok)state=await response.json();
  }catch{}
  if(state?.identity!==runnerIdentity||state.root!==root||typeof state.nonce!=='string')throw new Error(state?.identity?.startsWith('mg-coaching-supervised-qa-')?'Another QA version or project is running. Stop that run with Ctrl+C in its Terminal, then retry. No Chrome session was opened.':'The QA control port is already in use by another application. No Chrome session was opened.');
  if(['mobileClient','virtualPasskeys'].some(key=>typeof expected[key]==='boolean'&&state[key]!==expected[key]))throw new Error('The active QA run uses a different device/passkey mode. Stop it with Ctrl+C in its Terminal, then run the requested command again. No new Chrome session was opened.');
  if(state.ready){
   const response=await fetch(base+'/action',{method:'POST',headers:{Origin:base,'Content-Type':'application/json','X-QA-Control':state.nonce},body:JSON.stringify({action:'focus-controls'}),signal:AbortSignal.timeout(3000)});
   if(!response.ok)throw new Error('The existing QA session could not be focused. Use its controls at '+base+'. No new Chrome session was opened.');
  }
  return {started:false,base};
 }
}
