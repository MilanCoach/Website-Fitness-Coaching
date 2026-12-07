import {createHash,randomBytes} from 'node:crypto';
export function syncIdentity(origin,workerName){const url=new URL(origin);if(url.protocol!=='https:'||url.pathname!=='/'||url.search||url.hash||url.username||url.password)throw new Error('Use the HTTPS website address without a path.');if(url.hostname.endsWith('.workers.dev')&&url.hostname.split('.')[0]!==workerName)throw new Error('The website address and Worker name do not match in this configuration. No credentials were changed.');return {origin:url.origin,service:'com.milangrubor.coaching-sync.'+createHash('sha256').update(url.origin).digest('hex').slice(0,16)};}
export const canReuseLegacyCredential=(previous,origin)=>!previous?.credentialService&&previous?.origin?.replace(/\/$/,'')===new URL(origin).origin;
const pauses=[1000,2000,4000,8000,12000,16000,16000];
const verify=async(check,token)=>{const status=await check(token);if(status.protocol!==2)throw new Error('Deploy the website update before installing Mac sync.');return status;};
export async function activateSyncCredential({saved,legacy,save,configure,check,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),create=()=>randomBytes(32).toString('hex'),report=()=>{}}){
 const valid=token=>typeof token==='string'&&token.length>=24&&/^[a-zA-Z0-9._-]+$/.test(token);let token=valid(saved)?saved:valid(legacy)?legacy:null;
 if(token){try{await verify(check,token);await save(token);return token;}catch(error){if(error.status!==401)throw error;}}
 token=valid(saved)?saved:create();if(!valid(token))throw new Error('The generated sync credential is invalid.');await save(token);await configure(token);report('Waiting for this website to accept its saved sync credential…');
 for(let attempt=0;;attempt++){try{await verify(check,token);return token;}catch(error){if(error.status!==401)throw error;if(attempt>=pauses.length){const problem=new Error('This website still rejects its sync credential. The credential was kept in Keychain. Wait briefly and rerun this installer; it will reuse the saved credential.');problem.code='sync_activation_pending';throw problem;}await pause(pauses[attempt]);}}
}
