import {readFile,writeFile,mkdir,lstat,chmod,rename,rm} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

export function qaTargets(origin){
 const url=new URL(origin);
 if(url.origin==='https://sandbox.milangrubor.com')return {
  public:url.origin,admin:'https://sandbox.admin.milangrubor.com/',client:'https://sandbox.app.milangrubor.com/'
 };
 if(!['127.0.0.1','localhost'].includes(url.hostname))throw new Error('Use the sandbox or a local test build.');
 return {public:url.origin,admin:url.origin+'/admin',client:url.origin+'/app/'};
}

// Only the new Client QA target is changed. The coach, inbox and personal tabs
// keep the real browser's device settings and authenticators.
export async function prepareQAClient(context,page,{mobile=true,virtualPasskeys=false,credentialFile}={}){
 if(virtualPasskeys&&!credentialFile)throw new Error('A private QA credential file is required for virtual passkeys.');
 const cdp=await context.newCDPSession(page);
 let authenticatorId,webauthnEnabled=false,closed=false,writeError,pending=Promise.resolve();
 const events=[];
 const handlers=[];
 const privateFile=credentialFile&&path.resolve(credentialFile);
 const status=async()=>({mobile,virtualPasskeys,credentialCount:authenticatorId?(await cdp.send('WebAuthn.getCredentials',{authenticatorId})).credentials.length:null,events:[...events]});
 const persist=async()=>{
  if(!authenticatorId)return;
  const {credentials}=await cdp.send('WebAuthn.getCredentials',{authenticatorId});
  const temporary=privateFile+'.'+randomUUID()+'.tmp';
  try{
   await writeFile(temporary,JSON.stringify({schemaVersion:1,credentials},null,2)+'\n',{mode:0o600,flag:'wx'});
   await rename(temporary,privateFile);
  }finally{await rm(temporary,{force:true});}
 };
 const flush=async()=>{await pending;if(writeError)throw writeError;await persist();};
 const restore=async()=>{
  if(closed)return;closed=true;
  let failure;
  try{await flush();}catch(error){failure=error;}
  for(const [name,handler]of handlers)cdp.off(name,handler);
  if(authenticatorId){
   await cdp.send('WebAuthn.removeVirtualAuthenticator',{authenticatorId}).catch(()=>{});
   authenticatorId=undefined;
  }
  if(webauthnEnabled){await cdp.send('WebAuthn.disable').catch(()=>{});webauthnEnabled=false;}
  if(mobile){
   await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false}).catch(()=>{});
   await cdp.send('Emulation.setUserAgentOverride',{userAgent:''}).catch(()=>{});
   await cdp.send('Emulation.clearDeviceMetricsOverride').catch(()=>{});
  }
  await cdp.detach().catch(()=>{});
  if(failure)throw failure;
 };
 try{
  if(mobile){
   const {product}=await cdp.send('Browser.getVersion');
   const version=product.match(/\d+\.\d+\.\d+\.\d+/)?.[0]||'144.0.0.0';
   const major=version.split('.')[0];
   await cdp.send('Emulation.setUserAgentOverride',{
    userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/'+version+' Mobile Safari/537.36',platform:'Android',
    userAgentMetadata:{brands:[{brand:'Chromium',version:major},{brand:'Google Chrome',version:major}],fullVersionList:[{brand:'Chromium',version},{brand:'Google Chrome',version}],platform:'Android',platformVersion:'14.0.0',architecture:'',model:'Pixel 7',mobile:true,bitness:'',wow64:false}
   });
   await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,screenWidth:390,screenHeight:844,deviceScaleFactor:3,mobile:true,dontSetVisibleSize:true});
   await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  }
  if(virtualPasskeys){
   const directory=path.dirname(privateFile);
   await mkdir(directory,{recursive:true,mode:0o700});
   if((await lstat(directory)).isSymbolicLink())throw new Error('The QA passkey directory must not be a symlink.');
   let stored={schemaVersion:1,credentials:[]};
   try{
    const info=await lstat(privateFile);
    if(!info.isFile()||info.isSymbolicLink())throw new Error('The QA passkey file must be a regular private file.');
    stored=JSON.parse(await readFile(privateFile,'utf8'));
    if(stored.schemaVersion!==1||!Array.isArray(stored.credentials))throw new Error('Unrecognized QA passkey file.');
    await chmod(privateFile,0o600);
   }catch(error){if(error.code!=='ENOENT')throw new Error('Cannot read the existing QA passkey file. It has not been overwritten.');}
   await cdp.send('WebAuthn.enable',{enableUI:false});
   webauthnEnabled=true;
   ({authenticatorId}=await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}}));
   for(const credential of stored.credentials)await cdp.send('WebAuthn.addCredential',{authenticatorId,credential});
   for(const type of ['credentialAdded','credentialAsserted','credentialDeleted','credentialUpdated']){
    const name='WebAuthn.'+type;
    const handler=event=>{
     if(event.authenticatorId!==authenticatorId||closed)return;
     events.push({type,at:new Date().toISOString()});if(events.length>20)events.shift();
     pending=pending.then(persist).catch(()=>{writeError=new Error('QA passkeys could not be saved. Check the private qa-artifacts folder before stopping this run.');});
    };
    cdp.on(name,handler);handlers.push([name,handler]);
   }
   await persist();
  }
  return {status,flush,restore};
 }catch(error){
  // Initialization failures must not replace a corrupt or incompatible store.
  for(const [name,handler]of handlers)cdp.off(name,handler);
  if(authenticatorId)await cdp.send('WebAuthn.removeVirtualAuthenticator',{authenticatorId}).catch(()=>{});
  if(webauthnEnabled)await cdp.send('WebAuthn.disable').catch(()=>{});
  if(mobile){await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false}).catch(()=>{});await cdp.send('Emulation.setUserAgentOverride',{userAgent:''}).catch(()=>{});await cdp.send('Emulation.clearDeviceMetricsOverride').catch(()=>{});}
  await cdp.detach().catch(()=>{});
  throw error;
 }
}
