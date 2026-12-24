import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pwaFixture,origin} from './pwa-fixture.mjs';
import {emptyPlan,normalisePlan,clone,uid,nutrition} from '../assets/planner/model.js';
import {copyMeal,importPlanMeals,modifiedPlan} from '../assets/planner/content.js';
import {pwaRoute} from '../server/pwa-routing.js';
import {isPhone} from '../assets/pwa/phone.js';
const publish=(f,plan,extra={})=>f.planner.store.publish(f.env,{clientId:'client-a',plan,requestId:uid().replaceAll('-',''),baseVersionId:null,...extra},'Coach',origin);
function mealPlan(){const plan=emptyPlan();plan.targets.kcal=2200;plan.meals=[{id:'meal-a',name:'Oats',notes:{coach:'Have this before training.'},instructions:'Cook gently.',ingredients:[{id:'food-a',food:{id:'oats',name:'Oats',nutrients:{kcal:370,protein:13,carbs:60,fat:7}},quantity:100,unit:'g',notes:{coach:'Weigh dry.'}}]}];return normalisePlan(plan);}
const clientRequest=()=>new Request(origin+'/api/onboarding/client/bootstrap',{headers:{cookie:'mg_client=test-session','User-Agent':'Mozilla/5.0 (iPhone) Mobile Safari'}});
test('multiple personal plans isolate edits, enforce ownership and survive coach publication',async()=>{
 const f=await pwaFixture(),base=(await publish(f,mealPlan())).version;
 const save=(id,plan,revision=0)=>f.planner.diary.savePersonal(f.env,'client-a',{id,source:'own',baseVersionId:base.id,plan,revision},'client:client-a');
 const a=await save(uid(),{...clone(base.plan),title:'Training days'}),b=await save(uid(),{...clone(base.plan),title:'Rest days'});
 const edit=clone(a.plan);edit.meals[0].ingredients[0].quantity=140;const updated=await save(a.id,edit,a.revision);
 assert.equal((await f.planner.diary.personalPlans(f.env,'client-a')).length,2);assert.equal((await f.planner.diary.personalPlan(f.env,'client-a',{source:'own',planId:b.id})).plan.meals[0].ingredients[0].quantity,100);
 await assert.rejects(f.planner.diary.savePersonal(f.env,'client-b',{id:a.id,source:'own',baseVersionId:base.id,plan:edit,revision:0},'client:client-b'),error=>error.code==='plan_not_found');
 await assert.rejects(f.planner.diary.deletePersonal(f.env,'client-a',{id:a.id,revision:a.revision},'client:client-a'),error=>error.code==='planner_conflict');
 await publish(f,base.plan,{baseVersionId:base.id});assert.equal((await f.planner.diary.personalPlans(f.env,'client-a')).length,2);
 await f.planner.diary.deletePersonal(f.env,'client-a',{id:a.id,revision:updated.revision},'client:client-a');assert.equal((await f.planner.diary.personalPlans(f.env,'client-a'))[0].id,b.id);
});
test('authored notes survive drafts, duplication, diaries and request approval without impersonation',async()=>{
 const f=await pwaFixture(),base=(await publish(f,mealPlan())).version,draft=clone(base.plan);draft.meals[0].notes={coach:'Spoofed',client:'A later breakfast works better.'};draft.meals[0].ingredients[0].notes={coach:'Spoofed',client:'Use more oats.'};
 draft.meals.push(copyMeal(draft.meals[0]));const saved=await f.planner.diary.savePersonal(f.env,'client-a',{baseVersionId:base.id,plan:draft,revision:0},'client:client-a');
 for(const meal of saved.plan.meals){assert.equal(meal.notes.coach,'Have this before training.');assert.equal(meal.notes.client,'A later breakfast works better.');assert.equal(meal.ingredients[0].notes.coach,'Weigh dry.');}
 const request=await f.planner.diary.submitReview(f.env,'client-a',{baseVersionId:base.id,plan:saved.plan,note:'Please review'},'client:client-a'),approved=clone(saved.plan);approved.meals[0].notes.client='Coach cannot overwrite this';
 const next=(await publish(f,approved,{baseVersionId:base.id,reviewId:request.id})).version;assert.equal(next.plan.meals[0].notes.client,'A later breakfast works better.');assert.ok(await f.planner.diary.personalPlan(f.env,'client-a'));
 const day=await f.planner.diary.getDay(f.env,'client-a','2026-12-05');day.meals=importPlanMeals([],saved.plan);const diary=await f.planner.diary.saveDay(f.env,'client-a',{day},'client:client-a');assert.equal(diary.meals[0].notes.coach,'Have this before training.');assert.equal(diary.meals[0].ingredients[0].notes.client,'Use more oats.');
});
test('only the latest submitted request is pending; autosaved drafts do not update it',async()=>{
 const f=await pwaFixture(),base=(await publish(f,mealPlan())).version,draft=clone(base.plan);draft.meals[0].ingredients[0].quantity=120;
 await f.planner.diary.submitReview(f.env,'client-a',{baseVersionId:base.id,plan:draft,note:'First'},'client:client-a');draft.meals[0].ingredients[0].quantity=140;
 await f.planner.diary.savePersonal(f.env,'client-a',{baseVersionId:base.id,plan:draft,revision:0},'client:client-a');let rows=(await f.env.ONBOARDING_DB.prepare("SELECT * FROM planner_reviews WHERE status='pending'").all()).results;assert.equal(JSON.parse(rows[0].snapshot).meals[0].ingredients[0].quantity,120);
 await f.planner.diary.submitReview(f.env,'client-a',{baseVersionId:base.id,plan:draft,note:'Updated'},'client:client-a');rows=(await f.env.ONBOARDING_DB.prepare("SELECT * FROM planner_reviews WHERE status='pending'").all()).results;assert.equal(rows.length,1);assert.equal(JSON.parse(rows[0].snapshot).meals[0].ingredients[0].quantity,140);
});
test('independent encrypted plan saves, profile preferences and deletes have idempotent sync receipts',async()=>{
 const f=await pwaFixture(),registration=await f.register();await f.confirm(registration);const base=(await publish(f,mealPlan())).version,id=uid(),operationId=uid().replaceAll('-',''),payload={id,source:'own',baseVersionId:base.id,plan:base.plan,revision:0};
 const call=(action,payload,op=uid().replaceAll('-',''))=>f.signed({operationId:op,action,payload}).then(body=>f.service.client(f.env,f.identity,'device-sync',body,origin));
 const first=await call('personal-save',payload,operationId);assert.deepEqual(await call('personal-save',payload,operationId),first);assert.equal((await f.planner.diary.personalPlans(f.env,'client-a')).length,1);
 const profile=await f.planner.store.profile(f.env,'client-a'),updated=await call('profile',{...profile,preferences:{...profile.preferences,nutritionDefault:'personal:'+id}});assert.equal(updated.preferences.nutritionDefault,'personal:'+id);
 const deletion=uid().replaceAll('-','');await call('personal-delete',{id,revision:first.revision},deletion);await call('personal-delete',{id,revision:first.revision},deletion);assert.equal((await f.planner.diary.personalPlans(f.env,'client-a')).length,0);
});
test('diagnostics whitelist operational data and expose it only in the administrator dashboard',async()=>{
 const f=await pwaFixture(),input={operation:'day-save',code:'service_unavailable',correlationId:'test-correlation',payload:{privateNutrition:'never log this'},token:'secret',message:'private content'};
 await f.planner.client(clientRequest(),f.env,'sync-diagnostic',input,origin);await f.planner.client(clientRequest(),f.env,'sync-diagnostic',input,origin);
 const dashboard=await (await f.planner.admin(f.env,'sync-diagnostics',{},'Coach',origin)).json();assert.equal(dashboard.syncDiagnostics.length,1);assert.deepEqual(Object.keys(dashboard.syncDiagnostics[0].detail).sort(),['code','correlationId','operation','timestamp']);assert.ok(!JSON.stringify(dashboard).includes('secret'));assert.ok(!JSON.stringify(dashboard).includes('privateNutrition'));
 const boot=await (await f.planner.client(clientRequest(),f.env,'bootstrap',{},origin)).json();assert.equal(boot.syncDiagnostics,undefined);
});
test('desktops and tablets can open the app without changing cancellation or public routes',async()=>{
 const env={DOMAIN_MIGRATION_STAGE:'pwa',DOMAIN_APP_ORIGIN:origin,DOMAIN_PUBLIC_ORIGIN:'https://coaching.example',CLIENT_PORTAL_ORIGIN:origin,ASSETS:{fetch:async()=>new Response(await readFile(new URL('../client.html',import.meta.url)))}};
 for(const ua of ['Mozilla/5.0 (Windows NT 10.0)','Mozilla/5.0 (Macintosh; Intel Mac OS X)','Mozilla/5.0 (iPad) Mobile Safari','Mozilla/5.0 (Android 15; SM-X700) Chrome']){
  const page=await pwaRoute(new Request(origin+'/',{headers:{'User-Agent':ua}}),env),html=await page.text();assert.match(html,/data-mg-app="true"/);assert.match(html,/\/assets\/pwa\/entry.js/);assert.doesNotMatch(html,/Available only on mobile devices/);
  assert.match(page.headers.get('Content-Security-Policy'),/frame-ancestors 'self'/);
  assert.equal(await pwaRoute(new Request(origin+'/api/onboarding/client/bootstrap',{method:'POST',headers:{'User-Agent':ua}}),env),null);
 }
 assert.equal(isPhone('Mozilla/5.0 (Macintosh; Intel Mac OS X)',{maxTouchPoints:5}),false);assert.equal(isPhone('Mozilla/5.0 (iPhone) Mobile Safari'),true);assert.equal(isPhone('Mozilla/5.0 (Linux; Android) Mobile Chrome'),true);
 for(const path of ['/cancel','/cancel?verify=example'])assert.equal((await pwaRoute(new Request(origin+path),env)).headers.get('Location'),'https://coaching.example'+path);
 assert.equal(await pwaRoute(new Request('https://coaching.example/'),env),null);assert.equal(await pwaRoute(new Request('https://coaching.example/cancel'),env),null);
});
