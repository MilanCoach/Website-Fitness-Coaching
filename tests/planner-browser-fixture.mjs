import {pwaRoute} from '../server/pwa-routing.js';
import {setupInvitation} from './identity-fixture.mjs';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createHandler} from '../server/worker.js';
import {createCoachingPlanner} from '../server/coaching-planner.js';
import {emptyPlan,normalisePlan,uid} from '../assets/planner/model.js';
export async function plannerBrowserFixture({intake=false,pwa=false}={}){
 const f=intakeFixture(),a=await f.invite('alex@example.com'),b=await f.invite('other@example.com'),clientId=a.invite.clientId,otherId=b.invite.clientId;
 for(const [id,name]of [[clientId,'Alex Example'],[otherId,'Other Client']]){await f.env.ONBOARDING_DB.prepare("UPDATE coaching_clients SET status='active',name=?1 WHERE id=?2").bind(name,id).run();await f.env.ONBOARDING_DB.prepare('UPDATE onboarding_invites SET name=?1 WHERE client_id=?2').bind(name,id).run();}
 let intakeLinks=null;
 if(intake){
  const c=await f.invite('intake@example.com'),body=f.contract(c.token);body.identity.email='intake@example.com';const accepted=await f.api('submit',body);if(accepted.status!==201)throw new Error(JSON.stringify(accepted));
  const q=await f.api('admin/questionnaire',{clientId:c.invite.clientId},true);if(q.status!==201)throw new Error(JSON.stringify(q));const questionnaire=f.newestToken('intake@example.com');
  const check=await f.api('admin/checkins/send',{clientId:c.invite.clientId,periodEnd:'2026-12-05',periodDays:7,channel:'email'},true);if(check.status!==201)throw new Error(JSON.stringify(check));
  intakeLinks={contract:c.token,questionnaire,checkin:f.newestToken('intake@example.com'),clientId:c.invite.clientId};
 }
 delete f.env.PLUNK_API_KEY;f.env.WHATSAPP_DELIVERY_MODE='manual';
 const assets=path.resolve(fileURLToPath(new URL('../dist/',import.meta.url))),mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.ttf':'font/ttf','.pdf':'application/pdf'};
 f.env.ASSETS={async fetch(request){const url=new URL(request.url);let file=path.resolve(assets,'.'+decodeURIComponent(url.pathname));if(file!==assets&&!file.startsWith(assets+path.sep))return new Response('Not found',{status:404});try{if((await stat(file)).isDirectory())file=path.join(file,'index.html');return new Response(await readFile(file),{headers:{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}});}catch{return new Response('Not found',{status:404});}}};
 const handler=createHandler({now:()=>f.now,fetch:async()=>{throw new Error('External requests are disabled in this fixture.');},turnstileVerify:async()=>true});
 const server=createServer(async(incoming,outgoing)=>{try{const request=new Request('http://localhost:'+server.address().port+incoming.url,{method:incoming.method,headers:incoming.headers,...(!['GET','HEAD'].includes(incoming.method)?{body:incoming,duplex:'half'}:{})}),response=await pwaRoute(request,f.env)||await handler(request,f.env);outgoing.writeHead(response.status,Object.fromEntries(response.headers));outgoing.end(Buffer.from(await response.arrayBuffer()));}catch(error){outgoing.writeHead(500);outgoing.end(error.message);}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://localhost:'+server.address().port;f.env.ONBOARDING_ORIGIN=origin;if(pwa){f.setNow(Date.now());const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);Object.assign(f.env,{DOMAIN_MIGRATION_STAGE:'pwa',DOMAIN_APP_ORIGIN:origin,DOMAIN_PUBLIC_ORIGIN:origin.replace('localhost','127.0.0.1'),DOMAIN_LEGACY_CLIENT_ORIGIN:'http://legacy.localhost',CLIENT_PORTAL_ORIGIN:origin,PWA_OFFLINE_PRIVATE_JWK:JSON.stringify(await crypto.subtle.exportKey('jwk',keys.privateKey)),PWA_OFFLINE_PUBLIC_JWK:JSON.stringify(await crypto.subtle.exportKey('jwk',keys.publicKey))});}
 const planner=createCoachingPlanner({now:()=>f.now,mail:{enqueue:async()=>{}}});
 for(const id of [clientId,otherId]){const profile=await planner.store.profile(f.env,id);await planner.store.saveProfile(f.env,id,{...profile,enabled:true,guides:{overview:'Your training and nutrition are ready.',hydration:'Drink regularly through the day.'}},'Coach',{admin:true});}
 const food={id:'custom:oats',name:'Oats',names:{en:'Oats',fr:'Flocons d’avoine'},source:'Coach custom food',sourceVersion:'1',nutrients:{kcal:370,protein:13,carbs:60,fat:7,fibre:10,calcium:54,iron:4.7,magnesium:130,potassium:350,vitaminD:null,vitaminB12:null}},banana={id:'custom:banana',name:'Banana, raw',names:{en:'Banana, raw',fr:'Banane, pulpe, crue'},source:'Coach custom food',sourceVersion:'1',conversions:{piece:120},nutrients:{kcal:90,protein:1.2,carbs:20,fat:.2,fibre:2,calcium:5,iron:.3,magnesium:28,potassium:350,vitaminD:null,vitaminB12:null}};
 const nutrition=emptyPlan();nutrition.title='Nutrition plan';nutrition.targets={kcal:2400,protein:180,carbs:285,fat:60,fibre:30};nutrition.instructions='Keep meals flexible. Use the permitted alternatives or save a personal change.';nutrition.meals=[{id:'oats-meal',name:'Oats with banana',label:'Breakfast',timing:'08:00',instructions:'Cook the oats with water. Slice the banana and add before serving.',ingredients:[{id:'oats',food,quantity:80,unit:'g',swaps:[]},{id:'banana',food:banana,quantity:100,unit:'g',swaps:[{id:'extra-banana',food:banana,quantity:.5,unit:'piece'}]}]}];
 const training=emptyPlan('training');training.title='Push / Pull / Legs';training.instructions='Warm up gradually. Record every working set. Aim to improve repetitions within the prescribed range before increasing load. Keep technique controlled and stop an exercise if it causes pain.';training.routines=[{id:'push',name:'Push',strongUrl:'https://link.strong.app/example',instructions:'Use the order below.',exercises:[{id:'press',name:'Chest Press (Machine)',sets:'3',reps:'6–10',effort:'',rest:'',demoUrl:'https://www.youtube.com/watch?v=example',instructions:{en:'Keep your shoulder blades stable. Lower the handles slowly. Record the load and reps for every set.',fr:'Gardez les omoplates stables.'}}]}];
 for(const [id,p]of [[clientId,nutrition],[clientId,training],[otherId,{...nutrition,mode:'targets',meals:[]} ]])await planner.store.publish(f.env,{clientId:id,plan:normalisePlan(p),requestId:uid().replaceAll('-',''),baseVersionId:null},'Coach',origin);
 const invitation=await setupInvitation(planner.auth,f.env,clientId,origin),otherInvitation=await setupInvitation(planner.auth,f.env,otherId,origin);
 return {...f,intakeLinks,origin,server,planner,clientId,otherId,invitation,otherInvitation,close:()=>new Promise(resolve=>server.close(resolve))};
}
