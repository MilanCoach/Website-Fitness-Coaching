import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createClientNotifications} from '../assets/planner/notifications.js';
import {clientNotifications,notifyClient,notificationSettings} from '../server/client-notifications.js';
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
async function until(fn){for(let i=0;i<200;i++){if(await fn())return;await tick();}assert.fail('UI did not reach expected state');}
async function setup(t){
 const dom=new JSDOM('<!doctype html><body class="mg-client"><main id="portal"><div class="portal-content"></div></main></body>',{url:'https://app.example'}),w=dom.window;
 for(const [key,value]of Object.entries({window:w,document:w.document,Node:w.Node,navigator:w.navigator,Notification:{permission:'default'},localStorage:w.localStorage,requestAnimationFrame:fn=>setTimeout(fn,0)}))Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 Object.defineProperty(navigator,'serviceWorker',{value:{getRegistration:async()=>({pushManager:{getSubscription:async()=>null},getNotifications:async()=>[]})},configurable:true});
 const f=intakeFixture(),inv=await f.invite(),id=inv.invite.clientId,root=document.querySelector('.portal-content'),opened=[],views=[],data={profile:{clientId:id,preferences:{language:'en'}}};
 const api=async(action,input)=>{const response=await clientNotifications(f.env,id,action,input,f.now);if(!response)throw new Error('Unsupported action '+action);return response.json();};
 const controller=createClientNotifications({api,getData:()=>data,navigate:async value=>views.push(value),openSettings:async()=>views.push('notifications'),openTarget:async item=>opened.push(item)});
 t.after(()=>dom.window.close());return {f,id,root,controller,opened,views};
}
test('Home and Updates open their items, read-all leaves tasks unresolved, and the settings shortcut opens notification preferences',async t=>{
 const {f,id,root,controller,opened,views}=await setup(t);
 await notifyClient(f.env,{id:'plan-one',clientId:id,type:'plan',data:{kind:'training'},action:'training'},f.now);
 await notifyClient(f.env,{id:'account-one',clientId:id,type:'payment',action:'billing',requiresAction:true},f.now);
 await controller.home(root);assert.equal(root.querySelectorAll('.notification-row').length,2);root.querySelector('[data-notification-id="plan-one"]').click();await until(()=>opened.length===1);assert.equal(opened[0].id,'plan-one');
 root.replaceChildren();await controller.updates(root);root.querySelector('.notification-settings-button').click();await until(()=>views.includes('notifications'));
 const mark=[...root.querySelectorAll('button')].find(button=>button.textContent==='Mark all as read');mark.click();await until(async()=>!!(await f.env.ONBOARDING_DB.prepare('SELECT read_at FROM client_notifications WHERE id=\'account-one\'').first()).read_at);assert.equal((await f.env.ONBOARDING_DB.prepare('SELECT resolved_at FROM client_notifications WHERE id=\'account-one\'').first()).resolved_at,null);
 root.replaceChildren();await controller.home(root);assert.ok(root.querySelector('[data-notification-id="account-one"]'));assert.equal(root.querySelector('[data-notification-id="plan-one"]'),null);
});
test('notification settings persist real choices and reveal timing controls without any walkthrough or Learn more section',async t=>{
 const {f,id,root,controller}=await setup(t);await controller.preferences(root);
 for(const key of ['workouts','meals','weight','cardio','prs','streaks'])assert.equal(root.querySelector('#notification-pref-'+key).checked,false);
 assert.match(root.textContent,/When I publish/);assert.doesNotMatch(root.textContent,/Milan|Learn more|walkthrough/i);
 const meals=root.querySelector('#notification-pref-meals');meals.checked=true;meals.dispatchEvent(new window.Event('change',{bubbles:true}));await until(async()=>(await notificationSettings(f.env,id)).preferences.meals);await until(()=>root.textContent.includes('Breakfast'));
 assert.equal(root.querySelectorAll('.notification-time-field').length,6);
 const breakfast=[...root.querySelectorAll('.notification-time-field')].find(label=>label.textContent==='Breakfast').querySelector('input');breakfast.value='09:15';breakfast.dispatchEvent(new window.Event('change',{bubbles:true}));await until(async()=>(await notificationSettings(f.env,id)).preferences.mealBreakfast==='09:15');
});
