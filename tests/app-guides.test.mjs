import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {guideProgress,latestGuideProgress,guidePlacement} from '../assets/planner/guide-model.js';
import {createGuidePractice} from '../assets/planner/guide-practice.js';
import {GUIDE_TOPICS,INTRO_STEPS,searchGuideTopics} from '../assets/planner/guide-topics.js';
import {guideTopicTitle,hasGuideTranslation} from '../assets/planner/guide-locale.js';
import {createAppGuides} from '../assets/planner/guides.js';
import {intakeFixture} from './onboarding-fixture.mjs';
import {createPlannerStore} from '../server/planner-store.js';
import {tabSwipes} from '../assets/planner/navigation.js';

const tick=()=>new Promise(resolve=>setTimeout(resolve,12));
async function until(fn){for(let i=0;i<180;i++){if(await fn())return;await tick();}assert.fail('Expected guide state was not reached: '+document.body.textContent.slice(-1000));}
const clickText=(scope,text)=>{const node=[...scope.querySelectorAll('button,[role=menuitem]')].find(node=>node.textContent.trim()===text);assert.ok(node,'Missing control: '+text);node.click();return node;};
function setup(t){
 const dom=new JSDOM('<!doctype html><body class="mg-client"><main id="portal" class="planner"><div class="portal-content">Real account</div></main></body>',{url:'https://app.example',pretendToBeVisual:true}),w=dom.window;
 for(const [key,value]of Object.entries({window:w,document:w.document,Element:w.Element,Node:w.Node,navigator:w.navigator,Event:w.Event,CustomEvent:w.CustomEvent,localStorage:w.localStorage,MutationObserver:w.MutationObserver,getComputedStyle:w.getComputedStyle.bind(w),requestAnimationFrame:fn=>setTimeout(fn,0),cancelAnimationFrame:clearTimeout}))Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});w.scrollTo=()=>{};let scrolls=0;
 w.HTMLElement.prototype.scrollIntoView=function(){scrolls++;};
 w.HTMLElement.prototype.getBoundingClientRect=function(){const nav=this.classList.contains('portal-nav'),guide=this.classList.contains('app-guide-card');return {x:0,y:nav?700:guide?500:100,left:0,top:nav?700:guide?500:100,right:390,bottom:nav?780:guide?620:150,width:390,height:nav?80:guide?120:50};};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 const backing=createGuidePractice(),data=backing.data;data.profile.clientId='real-client';data.profile.name='Alex Example';let calls=[];
 globalThis.fetch=async()=>new Response(JSON.stringify({foods:backing.foods}),{headers:{'Content-Type':'application/json'}});
 const api=async(action,input)=>{calls.push({action,input});return backing.request(action,input);};
 const root=document.querySelector('#portal');let controller;
 controller=createAppGuides({root,getData:()=>data,api,navigate:async view=>{root.replaceChildren();if(view==='guides')controller.directory(root);},beforeStart:async()=>{}});
 t.after(()=>{controller.dispose();backing.dispose();dom.window.close();});
 return {controller,data,root,calls,w,scrolls:()=>scrolls};
}

test('guide state accepts only bounded resume metadata and discards content',()=>{
 assert.deepEqual(guideProgress({status:'started',activity:'training',updatedAt:123,draft:{weight:99},version:900}),{version:1,status:'started',activity:'training',updatedAt:123});
 assert.equal(guideProgress({status:'bad',activity:'nonexistent',updatedAt:Infinity}).status,'new');
 assert.equal(guideProgress({status:'completed',activity:'training'}).activity,'orientation');
 assert.equal(latestGuideProgress({status:'completed',updatedAt:10},{status:'started',updatedAt:5}).status,'completed');
});
test('instruction placement clears the bottom navigation and switches to the visible top for keyboard input',()=>{
 const bottom=guidePlacement({width:390,height:844,navTop:760,cardHeight:110});assert.ok(bottom.top+110<760);
 const keyboard=guidePlacement({width:390,height:370,top:0,navTop:760,cardHeight:110,keyboard:true,target:{top:180,bottom:220}});assert.equal(keyboard.top,12);assert.ok(keyboard.top+110<=180);
});
test('practice writes are isolated, example data is not persisted, and unsupported mutations never fall through',async()=>{
 const p=createGuidePractice(),before=structuredClone(p.state),events=[];p.subscribe(event=>events.push(event));
 await p.request('training-save',{kind:'weight',id:'example',value:{valueKg:88},revision:0});await tick();assert.equal(p.state.bodyWeights.length,before.bodyWeights.length+1);assert.equal(events[0].action,'training-save');
 const day=await p.request('day');day.meals=[];await p.request('day-save',{day});assert.equal((await p.request('day')).meals.length,0);
 await assert.rejects(p.request('billing-charge',{amount:100}),/outside the practice/);
 p.dispose();await assert.rejects(p.request('training-state'),/ended/);
});
test('all guide topics are unique and the obscure multi-day task is directly searchable',()=>{
 assert.equal(new Set(GUIDE_TOPICS.map(row=>row.id)).size,GUIDE_TOPICS.length);assert.ok(GUIDE_TOPICS.length>=25);
 assert.equal(searchGuideTopics('multiple days')[0].id,'multi-day-plan');
 assert.ok(searchGuideTopics('monthly totals').some(row=>row.id==='monthly-totals'));
});
test('all topic titles and instructions have German, French and Serbian copies',()=>{
 for(const language of ['de','fr','sr']){for(const topic of GUIDE_TOPICS)assert.notEqual(guideTopicTitle(language,topic),topic.title);for(const row of [...INTRO_STEPS,...GUIDE_TOPICS.flatMap(topic=>topic.steps)])assert.ok(hasGuideTranslation(language,row.text),language+': '+row.text);}
});
test('account guide progress survives ordinary and admin profile changes without a new migration',async()=>{
 const f=intakeFixture(),inv=await f.invite(),store=createPlannerStore({now:()=>f.now}),id=inv.invite.clientId;
 let profile=await store.profile(f.env,id);profile=await store.saveProfile(f.env,id,{...profile,preferences:{...profile.preferences,appGuide:{status:'started',activity:'training',updatedAt:10,practiceData:{bad:true}}}},'client:'+id);
 assert.equal(profile.preferences.appGuide.activity,'training');assert.equal(profile.preferences.appGuide.practiceData,undefined);
 profile=await store.saveProfile(f.env,id,{...profile,preferences:{language:'de'}},'client:'+id);assert.equal(profile.preferences.appGuide.activity,'training');
 profile=await store.saveProfile(f.env,id,{...profile,enabled:true,preferences:{...profile.preferences,appGuide:{status:'new'}}},'Coach',{admin:true});assert.equal(profile.preferences.appGuide.status,'started');
});
test('welcome has no Skip, explanation does, and an individual topic starts directly',async t=>{
 const {controller,root}=setup(t);controller.showWelcome();const welcome=document.querySelector('.app-guide-welcome');assert.match(welcome.querySelector('h1').textContent,/Alex/);assert.equal([...welcome.querySelectorAll('button')].some(node=>node.textContent==='Skip'),false);clickText(welcome,'Begin');await until(()=>welcome.classList.contains('is-explaining'));assert.match(welcome.textContent,/back button/);clickText(welcome,'Skip');await controller.saved;controller.showWelcome();assert.equal(document.querySelector('.app-guide-welcome'),null);
 await controller.open();const search=root.querySelector('input[type=search]');search.value='monthly totals';search.dispatchEvent(new window.Event('input'));assert.equal(root.querySelectorAll('[data-guide-topic]').length,1);root.querySelector('[data-guide-topic]').click();await until(()=>document.querySelector('.app-guide-card'));assert.equal(controller.active,true);assert.match(document.querySelector('.app-guide-card-text').textContent,/date selector/);assert.ok([...document.querySelectorAll('.app-guide-card button')].some(node=>node.textContent==='Skip'));
});
test('weight practice uses real controls, successful saving advances, and manual scrolling does not recenter the target',async t=>{
 const {controller,calls,root,scrolls,w}=setup(t);await controller.start('weight');assert.ok(root.hidden);document.querySelector('[data-guide=weight-add]').click();await until(()=>document.querySelector('dialog[open] input[type=number]'));
 const input=document.querySelector('dialog[open] input[type=number]');input.value='76.2';input.dispatchEvent(new w.Event('input',{bubbles:true}));clickText(input.closest('dialog'),'Save');await until(()=>document.querySelector('.app-guide-card-text')?.textContent.includes('latest weight'));
 const before=scrolls();document.dispatchEvent(new w.Event('scroll'));document.dispatchEvent(new w.Event('scroll'));await tick();assert.equal(scrolls(),before);assert.equal(calls.filter(row=>row.action==='training-save').length,0);
 controller.stop();assert.equal(root.id,'portal');assert.equal(root.hidden,false);assert.equal(document.querySelectorAll('.app-guide-practice').length,0);
});
test('training and check-in entry points use horizontal menus; History and Statistics live inside Training options',async t=>{
 const {controller}=setup(t);await controller.start('training-history');const menu=document.querySelector('[data-guide=training-menu]');assert.equal(menu.textContent,'⋯');assert.equal(document.querySelector('[data-guide=training-history]'),null);menu.click();await until(()=>document.querySelector('[data-guide=training-history]'));document.querySelector('[data-guide=training-history]').click();await until(()=>document.querySelector('.app-guide-card-text')?.textContent.includes('session to see'));controller.stop();await controller.start('checkin-feedback');assert.ok(document.querySelector('[data-guide=checkins-menu]'));assert.match(document.querySelector('[data-guide=checkins-menu]').textContent,/·/);
});
test('the multi-day meal-plan guide opens directly and creates a second day through the real personal-plan editor',async t=>{
 const {controller}=setup(t);await controller.start('multi-day-plan');document.querySelector('.nut-plan-selector').click();await tick();clickText(document,'Manage personal plans');await tick();document.querySelector('.nut-plan-list-row .nut-ellipsis').click();await tick();clickText(document,'Day templates');await tick();document.querySelector('.nut-plan-list-row .nut-ellipsis').click();await tick();clickText(document,'Duplicate day template');await until(()=>document.querySelector('.app-guide-card-text')?.textContent.includes('Each template'));assert.equal(document.querySelectorAll('.nut-plan-list-row').length,2);
});
test('intro covers each page and completes three practice tasks without writing client records',async t=>{
 const {controller,w,calls}=setup(t);await controller.start('intro',{settle:false});const card=()=>document.querySelector('.app-guide-card-text');assert.match(card().textContent,/daily tasks/);assert.equal(document.querySelector('.app-guide-outline').hidden,true);
 card().click();await until(()=>document.querySelector('[data-guide=home-menu-popup]'));assert.deepEqual([...document.querySelectorAll('[data-menu-item]')].map(node=>node.dataset.menuItem),['schedule','referrals','updates','settings','guide']);
 clickText(document.querySelector('.app-guide-card'),'Back');await until(()=>card()?.textContent.includes('daily tasks'));assert.equal(document.querySelector('.app-guide-welcome'),null);assert.equal(document.querySelector('[data-guide=home-menu-popup]'),null);
 card().click();await until(()=>document.querySelector('[data-guide=home-menu-popup]'));card().click();await until(()=>card()?.textContent.includes('open Nutrition'));assert.equal(document.querySelector('[data-guide=home-menu-popup]'),null);
 document.querySelector('[data-guide-tab=nutrition]').click();await until(()=>card()?.textContent.includes('log your food'));card().click();await until(()=>card()?.textContent.includes('80 g'));card().click();assert.match(card().textContent,/80 g/);
 document.querySelector('.nut-meal-name').click();await until(()=>document.querySelector('[data-guide-quantity="practice-oats"] input'));const input=document.querySelector('[data-guide-quantity="practice-oats"] input');input.focus();input.value='80';input.dispatchEvent(new w.Event('input',{bubbles:true}));await tick();assert.match(card().textContent,/80 g/);
 input.closest('.nut-quantity').dispatchEvent(new w.CustomEvent('nut:quantity-commit',{bubbles:true}));await until(()=>card()?.textContent.includes('open Training'));assert.equal(document.activeElement,input);assert.equal(input.isConnected,true);assert.match(input.closest('.nut-ingredient-row').querySelector('.nut-ingredient-name small').textContent,/296/);
 document.querySelector('[data-guide-tab=training]').click();await until(()=>card()?.textContent.includes('log your workouts'));card().click();document.querySelector('.training-template-name').click();await until(()=>document.querySelector('[data-guide=workout-start]'));document.querySelector('[data-guide=workout-start]').click();await until(()=>document.querySelector('.training-check-target input'));
 const done=document.querySelector('.training-check-target input');done.checked=true;done.dispatchEvent(new w.Event('change',{bubbles:true}));document.querySelector('.training-sheet-handle').click();await until(()=>card()?.textContent.includes('see Check-ins'));document.querySelector('[data-guide-tab=checkins]').click();await until(()=>card()?.textContent.includes('weekly check-in'));card().click();await until(()=>card()?.textContent.includes('current check-in'));card().click();assert.equal(document.querySelector('.checkin-app form'),null);document.querySelector('.checkin-start').click();await until(()=>card()?.textContent.includes('Have a look around'));assert.ok(document.querySelector('.checkin-app form'));card().click();await until(()=>document.querySelector('.app-guide-finish'));await controller.saved;
 assert.equal(document.querySelectorAll('.app-guide-finish').length,1);assert.equal(controller.progress().status,'completed');assert.equal(calls.filter(row=>['training-save','day-save'].includes(row.action)).length,0);assert.equal(document.querySelector('.app-guide-finish .app-guide-begin').textContent,'Start');
});
test('Skip leaves an unchanged meal alone and Back does not return to the welcome screen',async t=>{
 const {controller}=setup(t);await controller.start('intro',{settle:false});const card=()=>document.querySelector('.app-guide-card-text');card().click();await until(()=>document.querySelector('[data-guide=home-menu-popup]'));card().click();await until(()=>card()?.textContent.includes('open Nutrition'));document.querySelector('[data-guide-tab=nutrition]').click();await until(()=>card()?.textContent.includes('log your food'));card().click();await until(()=>card()?.textContent.includes('80 g'));document.querySelector('.nut-meal-name').click();await until(()=>document.querySelector('.nut-meal-detail'));clickText(document.querySelector('.app-guide-card'),'Skip');await until(()=>card()?.textContent.includes('open Training'));assert.match(document.querySelector('.nut-meal-list').textContent,/332/);clickText(document.querySelector('.app-guide-card'),'Back');await until(()=>card()?.textContent.includes('80 g'));assert.equal(document.querySelector('.app-guide-welcome'),null);
});
test('a shaded click pauses before activating its control, and the next click works',async t=>{
 const {controller,w}=setup(t);await controller.start('weight');const node=document.querySelector('[data-guide=cardio-add]');node.dispatchEvent(new w.Event('pointerdown',{bubbles:true,cancelable:true}));node.click();await until(()=>document.querySelector('.app-guide-layer').dataset.state==='paused');assert.equal(document.querySelector('dialog[open]'),null);node.dispatchEvent(new w.Event('pointerdown',{bubbles:true,cancelable:true}));node.click();await until(()=>document.querySelector('dialog[open]'));assert.match(document.querySelector('.app-guide-card-hint').textContent,/when you’re ready/);
});
test('resizing remeasures the current target; a removed target pauses safely',async t=>{
 const {controller,w}=setup(t);await controller.start('weight');const node=document.querySelector('[data-guide=weight-add]');node.getBoundingClientRect=()=>({left:40,top:300,right:84,bottom:344,width:44,height:44});w.dispatchEvent(new w.Event('resize'));await until(()=>document.querySelector('.app-guide-outline').style.left==='33px');node.remove();await until(()=>document.querySelector('.app-guide-layer').dataset.state==='paused');assert.match(document.querySelector('.app-guide-card-text').textContent,/changed/);clickText(document.querySelector('.app-guide-card'),'Skip');assert.equal(controller.active,false);
});
test('tab swipes work across navigation buttons while other controls and guide cards retain their gestures',t=>{
 const {root,w}=setup(t);root.innerHTML='<nav class="portal-nav"><button>Home</button></nav><button id="ordinary">Ordinary</button><div data-no-tab-swipe>Guide</div>';
 let current='home';const remove=tabSwipes({target:root,tabs:['home','nutrition'],current:()=>current,navigate:next=>current=next});
 const swipe=node=>{for(const [type,active,x]of [['touchstart',true,200],['touchmove',true,80],['touchend',false,80]]){const event=new w.Event(type,{bubbles:true});Object.defineProperties(event,{touches:{value:active?[{identifier:1,clientX:x,clientY:100}]:[]},changedTouches:{value:[{identifier:1,clientX:x,clientY:100}]}});node.dispatchEvent(event);}};
 swipe(root.querySelector('#ordinary'));assert.equal(current,'home');swipe(root.querySelector('[data-no-tab-swipe]'));assert.equal(current,'home');swipe(root.querySelector('.portal-nav button'));assert.equal(current,'nutrition');remove();
});

test('menu highlight waits for its opening animation; navigation keeps both outlines and a swipe cue',async t=>{
 const {controller,w}=setup(t);let opened;
 w.HTMLElement.prototype.animate=function(){return {finished:this.classList.contains('home-context-menu')?new Promise(resolve=>opened=resolve):Promise.resolve(),cancel(){}};};
 await controller.start('intro',{settle:false});document.querySelector('.app-guide-card-text').click();await until(()=>opened);
 assert.equal(document.querySelector('.app-guide-outline').hidden,true);
 assert.equal(document.querySelector('.app-guide-card-title').textContent,'Home');
 opened();await until(()=>document.querySelector('.app-guide-card-title').textContent==='Your menu');
 assert.equal(document.querySelector('.app-guide-outline').hidden,false);
 document.querySelector('.app-guide-card-text').click();await until(()=>document.querySelector('[data-guide-highlight=destination-tab]'));
 assert.equal(document.querySelector('.app-guide-dimmer').hasAttribute('hidden'),false);assert.equal(document.querySelector('.guide-swipe-cue').hidden,false);
 assert.ok(document.querySelector('[data-guide-highlight=destination-tab] .guide-highlight-fill'));
 const surface=document.querySelector('.app-guide-practice .portal-content');surface.dispatchEvent(new w.MouseEvent('pointerdown',{bubbles:true,cancelable:true,clientX:240,clientY:240}));assert.notEqual(document.querySelector('.app-guide-layer').dataset.state,'paused');
 for(const [type,active,x]of [['touchstart',true,240],['touchmove',true,100],['touchend',false,100]]){const event=new w.Event(type,{bubbles:true});Object.defineProperties(event,{touches:{value:active?[{identifier:1,clientX:x,clientY:240}]:[]},changedTouches:{value:[{identifier:1,clientX:x,clientY:240}]}});surface.dispatchEvent(event);}
 await until(()=>document.querySelector('.app-guide-card-text')?.textContent.includes('log your food'));
 assert.equal(document.querySelector('.guide-swipe-cue').hidden,true);assert.equal(document.querySelector('[data-guide-highlight=destination-tab]'),null);
});
