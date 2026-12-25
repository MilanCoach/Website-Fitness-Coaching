import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createClientNotifications} from '../assets/planner/notifications.js';
import {clientNotifications,notifyClient,notificationSettings} from '../server/client-notifications.js';
import {notificationLabel} from '../assets/coaching/notification-model.js';
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
async function until(fn){for(let i=0;i<200;i++){if(await fn())return;await tick();}assert.fail('UI did not reach expected state');}
async function setup(t){
 const dom=new JSDOM('<!doctype html><body class="mg-client"><main id="portal"><div class="portal-content"></div></main></body>',{url:'https://app.example'}),w=dom.window;
 for(const [key,value]of Object.entries({window:w,document:w.document,Node:w.Node,navigator:w.navigator,Notification:{permission:'default'},localStorage:w.localStorage,requestAnimationFrame:fn=>setTimeout(fn,0)}))Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 Object.defineProperty(navigator,'serviceWorker',{value:{getRegistration:async()=>({pushManager:{getSubscription:async()=>null},getNotifications:async()=>[]})},configurable:true});
 const f=intakeFixture(),inv=await f.invite(),id=inv.invite.clientId,root=document.querySelector('.portal-content'),opened=[],views=[],data={profile:{clientId:id,preferences:{language:'en'}}};
 let deviceOn=true;const device={endpoint:'https://fcm.googleapis.com/fcm/send/ui-test',toJSON:()=>({endpoint:'ui-test'}),async unsubscribe(){deviceOn=false;return true;}};Object.defineProperty(globalThis,'Notification',{value:{permission:'granted',requestPermission:async()=> 'granted'},configurable:true});Object.defineProperty(navigator,'serviceWorker',{value:{getRegistration:async()=>({pushManager:{getSubscription:async()=>deviceOn?device:null,subscribe:async()=>device},getNotifications:async()=>[]})},configurable:true});
 const api=async(action,input)=>{if(action==='push-subscribe'){deviceOn=true;return {ok:true};}if(action==='push-unsubscribe'){deviceOn=false;return {ok:true};}const response=await clientNotifications(f.env,id,action,input,f.now);if(!response)throw new Error('Unsupported action '+action);const result=await response.json();if(action==='notification-preferences')Object.assign(result,{pushConfigured:true,publicKey:'AAAA',subscribed:deviceOn});return result;};
 const controller=createClientNotifications({api,getData:()=>data,navigate:async value=>views.push(value),openSettings:async()=>views.push('notifications'),openTarget:async item=>opened.push(item)});
 t.after(()=>dom.window.close());return {f,id,root,controller,opened,views,data};
}
test('notification categories and their explanations use the selected language throughout settings',async t=>{
 const {root,controller,data}=await setup(t);data.profile.preferences.language='fr-FR';
 await controller.preferences(root);assert.match(root.textContent,/Horaires et confidentialité/);[...root.querySelectorAll('button')].find(node=>node.textContent.trim()==='Ton coaching').click();
 for(const [key,text]of [['checkins','Rappels de bilan'],['reviews','Retours sur tes bilans'],['plans','Mises à jour des programmes'],['schedule','Modifications du planning'],['account','Alertes du compte'],['referrals','Actualités du parrainage']]){
  assert.equal(root.querySelector('label[for="notification-pref-'+key+'"]').firstChild.textContent,text);
 }
 assert.doesNotMatch(root.textContent,/Check-in reminders|Schedule changes|On your check-in day/);
 const search=root.querySelector('#notification-preference-search');search.value='rappel supplémentaire';search.dispatchEvent(new window.Event('input',{bubbles:true}));assert.ok(root.querySelector('#notification-pref-followup'));
 for(const language of ['de','fr','sr'])for(const key of ['checkins','checkinsHint','reviews','plans','schedule','account','accountHint','referrals','referralsHint','workouts','workoutsHint','meals','mealsHint','weight','weightHint','cardioHint','prs','prsHint','streaks','streaksHint','quiet','quietHint','previews','previewsHint','localTime'])assert.notEqual(notificationLabel(language,key),notificationLabel('en',key),language+': '+key);
});
test('Home and Updates open their items, read-all leaves tasks unresolved, and the settings shortcut opens notification preferences',async t=>{
 const {f,id,root,controller,opened,views}=await setup(t);
 await notifyClient(f.env,{id:'plan-one',clientId:id,type:'plan',data:{kind:'training'},action:'training'},f.now);
 await notifyClient(f.env,{id:'account-one',clientId:id,type:'payment',action:'billing',requiresAction:true},f.now);
 await controller.home(root);assert.equal(root.querySelectorAll('.notification-row').length,2);root.querySelector('[data-notification-id="plan-one"]').click();await until(()=>opened.length===1);assert.equal(opened[0].id,'plan-one');
 root.replaceChildren();await controller.updates(root);root.querySelector('.notification-settings-button').click();await until(()=>views.includes('notifications'));
 const mark=[...root.querySelectorAll('button')].find(button=>button.textContent==='Mark all as read');mark.click();await until(async()=>!!(await f.env.ONBOARDING_DB.prepare('SELECT read_at FROM client_notifications WHERE id=\'account-one\'').first()).read_at);assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT resolved_at FROM client_notifications WHERE id=\'account-one\'').first()).resolved_at,null);
 root.replaceChildren();await controller.home(root);assert.ok(root.querySelector('[data-notification-id="account-one"]'));assert.equal(root.querySelector('[data-notification-id="plan-one"]'),null);
});
test('notification submenus and search persist individual choices; the master push switch preserves choices and disables push controls',async t=>{
 const {f,id,root,controller}=await setup(t);await controller.preferences(root);
 const button=label=>[...root.querySelectorAll('button')].find(row=>row.textContent===label);
 assert.ok(root.querySelector('#notification-push').checked);assert.ok(root.querySelector('#notification-pref-quiet'));assert.equal(button('Timing & privacy'),undefined);
 button('Optional reminders').click();
 for(const key of ['workouts','meals','weight','cardio','prs','streaks'])assert.equal(root.querySelector('#notification-pref-'+key).checked,false);
 const meals=root.querySelector('#notification-pref-meals');meals.checked=true;meals.dispatchEvent(new window.Event('change',{bubbles:true}));await until(async()=>(await notificationSettings(f.env,id)).preferences.meals);await until(()=>root.textContent.includes('Breakfast'));
 const breakfast=root.querySelector('#notification-pref-mealBreakfast');breakfast.value='09:15';breakfast.dispatchEvent(new window.Event('change',{bubbles:true}));await until(async()=>(await notificationSettings(f.env,id)).preferences.mealBreakfast==='09:15');
 const search=root.querySelector('#notification-preference-search');search.value='follow-up';search.dispatchEvent(new window.Event('input',{bubbles:true}));assert.ok(root.querySelector('#notification-pref-followup'));assert.equal(root.querySelector('#notification-pref-meals'),null);
 root.querySelector('.app-back-icon').click();const master=root.querySelector('#notification-push');master.checked=false;master.dispatchEvent(new window.Event('change',{bubbles:true}));await until(()=>!root.querySelector('#notification-push').checked&&!root.querySelector('#notification-push').disabled);
 assert.ok(root.querySelector('#notification-pref-quiet').matches(':disabled'));button('Invoices').click();assert.ok(root.querySelector('#notification-pref-invoices').matches(':disabled'));assert.equal(root.querySelector('#notification-pref-invoiceEmail').matches(':disabled'),false);
 root.querySelector('.app-back-icon').click();const off=root.querySelector('#notification-push');off.checked=true;off.dispatchEvent(new window.Event('change',{bubbles:true}));await until(()=>root.querySelector('#notification-push').checked&&!root.querySelector('#notification-push').disabled);button('Optional reminders').click();assert.equal(root.querySelector('#notification-pref-meals').checked,true);assert.equal(root.querySelector('#notification-pref-mealBreakfast').value,'09:15');
});
test('every invoice keeps its inline Turn off action; disabling and Undo affect the category without opening the notice',async t=>{
 const {f,id,root,controller,opened}=await setup(t);
 for(const number of [1,2])await notifyClient(f.env,{id:'invoice-'+number,clientId:id,type:'invoice',action:'invoices',data:{mode:'test',number:'2026-00'+number,total:18000,status:'open',currency:'eur'}},f.now+number);
 await controller.home(root);assert.equal(root.querySelectorAll('.notification-turn-off').length,2);assert.equal(root.querySelector('.notification-open'),null);assert.doesNotMatch(root.textContent,/added your new invoice/);
 root.querySelector('.notification-turn-off').click();await until(()=>root.querySelectorAll('.notification-row').length===0);assert.equal(opened.length,0);assert.equal((await notificationSettings(f.env,id)).preferences.invoices,false);assert.equal(document.querySelector('.nut-toast span').textContent,'Notifications off for invoices');
 document.querySelector('.nut-toast button').click();await until(()=>root.querySelectorAll('.notification-row').length===2);assert.equal(root.querySelectorAll('.notification-turn-off').length,2);
});
test('notification search finds individual items and both swipe directions dismiss with Undo while retaining unresolved tasks',async t=>{
 const {f,id,root,controller}=await setup(t);
 for(const [name,type]of [['first','payment'],['second','security']])await notifyClient(f.env,{id:name,clientId:id,type,action:'settings',requiresAction:true},f.now);
 await controller.updates(root);const search=root.querySelector('input[type=search]');search.value='payment';search.dispatchEvent(new window.Event('input'));assert.equal(root.querySelectorAll('.notification-row').length,1);search.value='';search.dispatchEvent(new window.Event('input'));
 for(const dx of [-100,100]){
  const node=root.querySelector('[data-notification-id=first]');
  for(const [type,x]of [['pointerdown',160],['pointermove',160+dx],['pointerup',160+dx]]){const event=new window.MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:100,button:0});Object.defineProperty(event,'pointerId',{value:1});node.dispatchEvent(event);}
  await until(()=>!root.querySelector('[data-notification-id=first]'));const row=await f.env.ONBOARDING_DB.prepare("SELECT * FROM client_notifications WHERE id='first'").first();assert.ok(row.dismissed_at);assert.equal(row.resolved_at,null);
  document.querySelector('.nut-toast button').click();await until(()=>root.querySelector('[data-notification-id=first]'));
 }
});
