import {nutritionText as _mgText, nutritionMessage as _mgFormat} from '../planner/nutrition/locale.js';
// Shared, dependency-free formats used by the Worker and the installed app.
export const MAX_OFFLINE_MS=7*86400000;
export const IDLE_MS=60*60000;
export const encode=value=>new TextEncoder().encode(value);
export const decode=value=>new TextDecoder().decode(value);
export function b64(value){let s='';for(const byte of new Uint8Array(value))s+=String.fromCharCode(byte);return btoa(s).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');}
export function bytes(value){if(typeof value!=='string'||!/^[A-Za-z0-9_-]*$/.test(value))throw new Error(_mgText("Invalid binary encoding"));return Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-value.length%4)%4)),c=>c.charCodeAt(0));}
export const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
export const digest=async value=>b64(await crypto.subtle.digest('SHA-256',typeof value==='string'?encode(value):value));
export const signingKey=async(jwk,usage)=>crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,[usage]);
export async function sign(value,key){return b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,encode(value)));}
export async function verify(value,signature,key){try{return await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,bytes(signature),encode(value));}catch{return false;}}
export async function signAuthorization(claims,jwk){const body=b64(encode(JSON.stringify(claims))),key=await signingKey(jwk,'sign');return body+'.'+await sign(body,key);}
export async function verifyAuthorization(token,jwk,{installationId,origin,now=Date.now(),credentialId,allowExpired=false}={}){
 if(typeof token!=='string')throw new Error(_mgText("Offline authorization missing"));
 const parts=token.split('.');if(parts.length!==2||!await verify(parts[0],parts[1],await signingKey(jwk,'verify')))throw new Error(_mgText("Offline authorization could not be verified"));
 const data=JSON.parse(decode(bytes(parts[0])));
 if(data.v!==1||data.installationId!==installationId||data.origin!==origin||data.credentialId!==credentialId||!Number.isSafeInteger(data.iat)||!Number.isSafeInteger(data.exp)||data.exp<=data.iat||data.exp-data.iat>MAX_OFFLINE_MS||!allowExpired&&(now<data.iat-60000||now>=data.exp))throw new Error(_mgText("Connect to the internet to renew offline access"));
 return data;
}
export async function encryptionKey(prf,salt){const key=await crypto.subtle.importKey('raw',prf,'HKDF',false,['deriveKey']);return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:bytes(salt),info:encode('MG Coaching installation encryption v1')},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
export const aesKey=raw=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
export async function seal(key,value,aad){const iv=crypto.getRandomValues(new Uint8Array(12));return {v:1,iv:b64(iv),ciphertext:b64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode(aad)},key,encode(JSON.stringify(value))))};}
export async function unseal(key,value,aad){if(value?.v!==1)throw new Error(_mgText("Unknown encrypted data format"));return JSON.parse(decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(value.iv),additionalData:encode(aad)},key,bytes(value.ciphertext))));}
export function derToRaw(signature,size=32){const value=new Uint8Array(signature);if(value[0]!==48)throw new Error(_mgText("Invalid assertion signature"));let at=1,length=value[at++];if(length&128){const count=length&127;if(count>2)throw new Error(_mgText("Invalid assertion signature"));length=0;for(let i=0;i<count;i++)length=length*256+value[at++];}if(length!==value.length-at)throw new Error(_mgText("Invalid assertion signature"));const result=new Uint8Array(size*2);for(let n=0;n<2;n++){if(value[at++]!==2)throw new Error(_mgText("Invalid assertion signature"));let len=value[at++];if(len<1||at+len>value.length)throw new Error(_mgText("Invalid assertion signature"));let number=value.slice(at,at+len);at+=len;while(number.length>size&&number[0]===0)number=number.slice(1);if(number.length>size)throw new Error(_mgText("Invalid assertion signature"));result.set(number,n*size+size-number.length);}if(at!==value.length)throw new Error(_mgText("Invalid assertion signature"));return result;}
export async function verifyAssertion(assertion,{challenge,rpId,origin,credentialId,publicKey}){
 if(assertion?.id!==credentialId||assertion.type!=='public-key')throw new Error(_mgText("Use this installation’s registered passkey"));
 const response=assertion.response,client=bytes(response.clientDataJSON),auth=bytes(response.authenticatorData),data=JSON.parse(decode(client));
 if(data.type!=='webauthn.get'||data.challenge!==challenge||data.origin!==origin||data.crossOrigin===true||auth.length<37||(auth[32]&5)!==5)throw new Error(_mgText("Passkey user verification is required"));
 const rpHash=new Uint8Array(await crypto.subtle.digest('SHA-256',encode(rpId)));if(!rpHash.every((b,i)=>b===auth[i]))throw new Error(_mgText("Passkey belongs to another app"));
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',client)),signed=new Uint8Array(auth.length+hash.length);signed.set(auth);signed.set(hash,auth.length);
 const ec=publicKey.kty==='EC';if(!ec&&publicKey.kty!=='RSA')throw new Error(_mgText("Unsupported passkey"));
 const algorithm=ec?{name:'ECDSA',namedCurve:'P-256'}:{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},key=await crypto.subtle.importKey('jwk',publicKey,algorithm,false,['verify']);
 if(!await crypto.subtle.verify(ec?{name:'ECDSA',hash:'SHA-256'}:algorithm,key,ec?derToRaw(bytes(response.signature)):bytes(response.signature),signed))throw new Error(_mgText("Passkey verification failed"));
 return true;
}
export function clockState(previous={},wall=Date.now(),mono=typeof performance==='undefined'?0:performance.now()){
 const manipulated=previous.wall&&wall<previous.wall-5000||previous.mono!==undefined&&mono>=previous.mono&&previous.wall&&Math.abs((wall-previous.wall)-(mono-previous.mono))>120000;
 return {wall:Math.max(wall,previous.wall||0),mono,manipulated:!!manipulated};
}
