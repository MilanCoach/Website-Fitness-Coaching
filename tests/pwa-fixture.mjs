import {encodeCBOR} from '@levischuck/tiny-cbor';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {createInstallations} from '../server/pwa-installations.js';
import {createIntakeMail} from '../server/onboarding-mail.js';
import {hash} from '../server/onboarding-core.js';
import {b64,bytes,encode,random,sign} from '../assets/pwa/crypto.js';
export const origin='https://app.coaching.example';
const join=(...parts)=>{const output=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const part of parts){output.set(part,offset);offset+=part.length;}return output;};
function der(raw){const integer=value=>{while(value[0]===0&&value.length>1)value=value.slice(1);if(value[0]&128)value=join(new Uint8Array([0]),value);return join(new Uint8Array([2,value.length]),value);},sequence=join(integer(raw.slice(0,32)),integer(raw.slice(32)));return join(new Uint8Array([48,sequence.length]),sequence);}
export async function pwaFixture(){
 const f=intakeFixture(),credentialKeys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),credentialPublic=await crypto.subtle.exportKey('jwk',credentialKeys.publicKey),credentialId=random(),signer=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 f.env.CLIENT_PORTAL_ORIGIN=origin;f.env.PWA_OFFLINE_PRIVATE_JWK=JSON.stringify(await crypto.subtle.exportKey('jwk',signer.privateKey));f.env.PWA_OFFLINE_PUBLIC_JWK=JSON.stringify(await crypto.subtle.exportKey('jwk',signer.publicKey));
 const db=f.env.ONBOARDING_DB;
 for(const id of ['client-a','client-b']){await db.prepare("INSERT INTO coaching_clients(id,name,email,status,created_at,updated_at) VALUES (?1,'Alex Example',?2,'active',1,1)").bind(id,id+'@example.com').run();await db.prepare("INSERT INTO planner_profiles(client_id,enabled,preferences,guides,updated_at,updated_by) VALUES (?1,1,'{}','{}',1,'Coach')").bind(id).run();}
 const cose=encodeCBOR(new Map([[1,2],[3,-7],[-1,1],[-2,bytes(credentialPublic.x)],[-3,bytes(credentialPublic.y)]]));
 await db.prepare("INSERT INTO planner_passkeys(id,client_id,public_key,counter,transports,device_type,backed_up,label,created_at,rp_id) VALUES (?1,'client-a',?2,0,'[]','multiDevice',1,'Test passkey',?3,'app.coaching.example')").bind(credentialId,Buffer.from(cose).toString('base64'),f.now).run();
 const sessionTokenHash=await hash('test-session');await db.prepare("INSERT INTO planner_sessions(token_hash,client_id,created_at,expires_at,last_activity_at,credential_id) VALUES (?1,'client-a',?2,?3,?2,?4)").bind(sessionTokenHash,f.now,f.now+7*86400000,credentialId).run();
 const planner=createCoachingPlanner({now:()=>f.now,pdf:async()=>new TextEncoder().encode('%PDF-1.7 test')}),mail=createIntakeMail({now:()=>f.now,fetch:async()=>Response.json({success:true})}),service=createInstallations({now:()=>f.now,mail,store:planner.store,diary:planner.diary}),identity={client_id:'client-a',credentialId,sessionTokenHash,sessionCreatedAt:f.now,status:'active',email:'client-a@example.com'},installationId=random(),deviceKeys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),devicePublic=await crypto.subtle.exportKey('jwk',deviceKeys.publicKey);
 const signed=async body=>{const data={installationId,...body,stamp:f.now,nonce:random()};return {...data,signature:await sign(JSON.stringify(data),deviceKeys.privateKey)};};
 async function assertion(challenge,{uv=true,assertionOrigin=origin}={}){const clientData=encode(JSON.stringify({type:'webauthn.get',challenge,origin:assertionOrigin,crossOrigin:false})),auth=join(new Uint8Array(await crypto.subtle.digest('SHA-256',encode('app.coaching.example'))),new Uint8Array([uv?5:1,0,0,0,0])),hash=new Uint8Array(await crypto.subtle.digest('SHA-256',clientData)),signature=der(new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},credentialKeys.privateKey,join(auth,hash))));return {id:credentialId,rawId:credentialId,type:'public-key',response:{clientDataJSON:b64(clientData),authenticatorData:b64(auth),signature:b64(signature),userHandle:null},clientExtensionResults:{}};}
 const register=()=>service.client(f.env,identity,'device-register',{id:installationId,publicKey:devicePublic,label:'Test phone'},origin);
 const confirm=async registration=>service.client(f.env,identity,'device-confirm',await signed({assertion:await assertion(registration.testChallenge)}),origin);
 return {...f,service,planner,identity,installationId,deviceKeys,devicePublic,credentialId,credentialPublic,signed,assertion,register,confirm,get now(){return f.now;}};
}
