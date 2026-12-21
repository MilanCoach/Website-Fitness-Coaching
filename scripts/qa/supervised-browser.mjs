export const runnerIdentity='mg-coaching-supervised-qa-one-window-v1';

export async function createQATabs(browser){
 const context=await browser.newContext({viewport:null,acceptDownloads:true});
 const tabs={control:await context.newPage()};
 // Open ordinary tabs from the same window, rather than creating new windows.
 const openTab=async name=>{
  const opened=context.waitForEvent('page');
  await tabs.control.evaluate(name=>{window.open('about:blank',name);},'mg-qa-'+name);
  return await opened;
 };
 for(const name of ['admin','client','mail'])tabs[name]=await openTab(name);
 const network=await context.newCDPSession(tabs.client);
 await network.send('Network.enable');
 return {context,tabs,openTab,async clientOffline(offline){
  await network.send('Network.emulateNetworkConditions',{offline,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 }};
}

export async function reserveControl(server,port,root){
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
  if(state?.identity!==runnerIdentity||state.root!==root||typeof state.nonce!=='string')throw new Error('The QA control port is already in use by another application. No Chrome session was opened.');
  if(state.ready){
   const response=await fetch(base+'/action',{method:'POST',headers:{Origin:base,'Content-Type':'application/json','X-QA-Control':state.nonce},body:JSON.stringify({action:'focus-controls'}),signal:AbortSignal.timeout(3000)});
   if(!response.ok)throw new Error('The existing QA session could not be focused. Use its controls at '+base+'. No new Chrome session was opened.');
  }
  return {started:false,base};
 }
}
