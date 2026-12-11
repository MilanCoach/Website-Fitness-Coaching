import {b64,bytes,random} from './crypto.js';

// PRF outputs stay in memory and are deliberately excluded from server JSON.
export function assertionJSON(credential){const r=credential.response,extensions=credential.getClientExtensionResults();return {id:credential.id,rawId:b64(credential.rawId),type:credential.type,authenticatorAttachment:credential.authenticatorAttachment,response:{clientDataJSON:b64(r.clientDataJSON),authenticatorData:b64(r.authenticatorData),signature:b64(r.signature),userHandle:r.userHandle?b64(r.userHandle):null},clientExtensionResults:{...(extensions.credProps?{credProps:extensions.credProps}:{}),...(extensions.prf?{prf:{enabled:extensions.prf.enabled}}:{})}};}
export async function assertion(options,{salt,credentialId}={}){
 const publicKey={...options,challenge:bytes(options.challenge),userVerification:'required',allowCredentials:credentialId?[{id:bytes(credentialId),type:'public-key'}]:(options.allowCredentials||[]).map(row=>({...row,id:bytes(row.id)})),extensions:{...(options.extensions||{}),...(salt?{prf:{eval:{first:bytes(salt)}}}:{})}};
 const credential=await navigator.credentials.get({publicKey}),prf=credential.getClientExtensionResults().prf?.results?.first;
 return {json:assertionJSON(credential),prf:prf?new Uint8Array(prf):null};
}
export const offlineAssertion=meta=>assertion({challenge:random(),rpId:location.hostname,timeout:120000},{salt:meta.salt,credentialId:meta.credentialId});
