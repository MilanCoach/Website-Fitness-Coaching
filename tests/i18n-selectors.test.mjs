import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFile} from 'node:fs/promises';

const dom=new JSDOM('<!doctype html><html><head><meta name="theme-color"></head><body><main id="portal"></main></body></html>',{url:'https://coaching.example/client?lang=de'});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.Node=dom.window.Node;
window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new window.Event('close'));};
const {getLanguage,setLanguage}=await import('../assets/i18n/core.js');
const {unlockLanguage,unlockMenu,loginScreen}=await import('../assets/planner/app-controls.js');
const {createSettings}=await import('../assets/planner/settings.js');
const {adminText,adminTranslationRows}=await import('../assets/admin/text.js');
const tick=async(t,amount)=>{t.mock.timers.tick(amount);for(let n=0;n<15;n++)await Promise.resolve();};

test('login selector uses the common language state and persists every supported language',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const portal=document.querySelector('#portal');let refreshed=0;
 assert.equal(unlockLanguage(),'de');assert.match(loginScreen({onUnlock(){}}).screen.textContent,/Mit Passkey entsperren/);
 for(const language of ['fr','sr','en','de']){
  const menu=unlockMenu(()=>{refreshed++;});portal.replaceChildren(menu);
  const control=[...menu.querySelectorAll('select')].at(-1);
  assert.deepEqual([...control.options].map(row=>row.value),['en','de','fr','sr']);
  control.value=language;control.dispatchEvent(new window.Event('change'));
  assert.equal(getLanguage(),language,'Persist before the menu can be removed by sign-in');
  await tick(t,2000);await tick(t,250);
  assert.equal(getLanguage(),language);assert.equal(unlockLanguage(),language);
  assert.equal(document.documentElement.lang,language==='sr'?'sr-Latn':language);
  for(const key of ['mg-language','mg_app_language','mg-questionnaire-language'])assert.equal(localStorage.getItem(key),language);
  assert.equal(portal.inert,false);assert.equal(document.querySelector('.app-language-overlay'),null);
 }
 assert.equal(refreshed,4);
});

test('client settings has one interface selector and an independent exercise selector, with no food selector',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});setLanguage('en');
 const portal=document.querySelector('#portal');let data={profile:{clientId:'client-a',preferences:{language:'en',exerciseLanguage:'fr',theme:'black'},guides:{}}},saved=[],changed=[];
 let settings;const render=async()=>{portal.replaceChildren();await settings.render(portal);};
 settings=createSettings({getData:()=>data,api:async(action,body)=>{assert.equal(action,'profile');saved.push(body);return structuredClone(body);},setProfile:profile=>data.profile=profile,renderApp:render,onPreferencesChanged:async patch=>{changed.push(patch);await render();},navigate(){},signOut(){},renderNotifications(){}});
 await settings.show('language');
 assert.equal(portal.querySelectorAll('.app-language-row').length,2);
 assert.equal(portal.textContent.includes('Food database'),false);
 const interfaceRow=portal.querySelector('.app-language-row');interfaceRow.querySelector('.app-language-value').click();
 const dialog=document.querySelector('dialog[open]');assert.ok(dialog);
 [...dialog.querySelectorAll('.app-settings-row')].find(row=>row.textContent==='Srpski').click();
 await tick(t,2000);await tick(t,250);
 assert.equal(saved.length,1);assert.equal(saved[0].preferences.language,'sr');assert.equal(saved[0].preferences.exerciseLanguage,'fr');assert.equal(saved[0].preferences.foodLanguage,undefined);
 assert.equal(data.profile.preferences.language,'sr');assert.equal(getLanguage(),'sr');assert.equal(document.documentElement.lang,'sr-Latn');
 assert.equal(changed.length,1);assert.equal(document.querySelector('.app-language-overlay'),null);settings.cancel();
});

test('admin interface labels have four complete language rows and preserve unknown client text',()=>{
 for(const row of Object.values(adminTranslationRows)){assert.equal(row.length,3);assert.ok(row.every(text=>typeof text==='string'&&text.length));}
 assert.equal(adminText('Settings','de'),'Einstellungen');assert.equal(adminText('Settings','fr'),'Paramètres');assert.equal(adminText('Settings','sr'),'Podešavanja');
 assert.equal(adminText('Alex: leave my plan title unchanged','sr'),'Alex: leave my plan title unchanged');
});

test('admin food search follows interface language and does not restore the retired food-language preference',async()=>{
 const plans=await readFile(new URL('../assets/admin/plans.js',import.meta.url),'utf8');
 assert.doesNotMatch(plans,/mg_planner_food_language|Coach food database language/);
 assert.match(plans,/foodLanguage:getLanguage\(\),language:getLanguage\(\)/);
});

test('admin language selection updates the mounted navigation while preserving client names',async()=>{
 setLanguage('en');
 const {mountWorkspace}=await import('../assets/admin/workspace.js');
 const {renderWorkspaceSettings}=await import('../assets/admin/settings.js');
 const make=tag=>document.createElement(tag),shell=make('div'),sidebar=make('aside'),main=make('main'),content=make('div'),nav=make('nav'),footer=make('div'),session=make('span');
 document.querySelector('#portal').replaceChildren(shell);shell.append(sidebar,main);main.append(content);sidebar.append(nav,footer);
 let network=0;const errors=[],ctx={content,workspaceState:{},status:{owner:'Milan'},configuration:{adminAuth:{accessEnabled:true}},clients:[{id:'one',name:'Settings',email:'client@example.test',lifecycle:'left'}],applicants:[],checkinData:{checkins:[],awaiting:[]},planReviews:[],requests:{pauses:[],cancellations:[]},workspaceRecords:{},billing:{invoices:[],accounts:[]},referralData:{},retentionTasks:[],error:error=>errors.push(error),api:async action=>{network++;assert.equal(action,'admin/plans/defaults');return {values:{monthlyMinor:20000,assessmentMinor:5000,responseHours:48,checkinChannel:'email'}};}};
 const workspace=mountWorkspace({shell,sidebar,main,content,nav,footer,getContext:()=>ctx,signOut(){},session});
 globalThis.requestAnimationFrame=callback=>callback();workspace.remember({view:'client',id:'one'});await renderWorkspaceSettings(ctx);
 assert.ok(nav.querySelector('button[aria-label="Clients"]'));
 const select=content.querySelector('select[aria-label="Interface language"]');assert.ok(select);
 select.value='de';select.dispatchEvent(new window.Event('change'));await Promise.resolve();
 assert.equal(getLanguage(),'de');assert.ok(nav.querySelector('button[aria-label="Klienten"]'));
 assert.equal(content.querySelector('h1').textContent,'Einstellungen');assert.equal(content.querySelector('select[aria-label="'+adminText('Interface language')+'"]').value,'de');
 assert.equal(document.querySelector('.brand small').textContent,'Coach-Arbeitsbereich');assert.match(document.querySelector('.workspace-breadcrumbs').textContent,/Settings/);assert.equal(errors.length,0);
 workspace.dispose();
});

test('legacy profile reads discard the retired food language while preserving preferences',async()=>{
 const {createPlannerStore}=await import('../server/planner-store.js');
 const preferences={language:'de',foodLanguage:'fr',exerciseLanguage:'sr',massUnit:'g',customFlag:true};
 const env={ONBOARDING_DB:{prepare(sql){return {bind(){return this;},async first(){if(sql.includes('coaching_clients'))return {name:'Alex',email:'alex@example.test'};if(sql.includes('planner_profiles'))return {enabled:1,preferences:JSON.stringify(preferences),guides:'{}',revision:4};return null;},async all(){return {results:[]};}};}}};
 const profile=await createPlannerStore().profile(env,'client-a');
 assert.equal(profile.preferences.foodLanguage,undefined);assert.equal(profile.preferences.language,'de');assert.equal(profile.preferences.exerciseLanguage,'sr');assert.equal(profile.preferences.customFlag,true);
 assert.equal(preferences.foodLanguage,'fr');
});

test('translated client-directory controls leave a client name matching a UI label untouched',async()=>{
 const {renderClients}=await import('../assets/admin/clients.js');
 const root=document.createElement('section'),client={id:'copy-boundary',name:'Invite client',email:'qa@example.invalid',lifecycle:'active'};
 const ctx={content:root,clients:[client],billing:{accounts:[]},invite(){},go(){}};
 for(const [language,title]of [['de','Klienten'],['sr','Klijenti']]){
  setLanguage(language);root.replaceChildren();renderClients(ctx,{view:'clients'});
  assert.equal(root.querySelector('h1').textContent,title);
  assert.equal(root.querySelector('.client-directory-name').textContent,'Invite client');
  assert.equal(root.querySelector('input').getAttribute('placeholder'),adminText('Search clients',language));
  assert.equal(client.name,'Invite client');
 }
 setLanguage('en');
});

test('blocked storage and storage quota errors retain language in the current window',()=>{
 const originalWindow=globalThis.window,originalDocument=globalThis.document;
 try{
  const blocked=new JSDOM('<html></html>',{url:'https://milangrubor.com/client'});
  Object.defineProperty(blocked.window,'localStorage',{get(){throw new Error('Storage blocked');}});
  globalThis.window=blocked.window;globalThis.document=blocked.window.document;
  setLanguage('fr');assert.equal(getLanguage(),'fr');assert.equal(document.documentElement.lang,'fr');
  blocked.window.history.replaceState(null,'','?lang=de');assert.equal(getLanguage(),'de');
  setLanguage('sr');assert.equal(getLanguage(),'sr');assert.equal(new URL(blocked.window.location.href).searchParams.get('lang'),'sr');
  const quota=new JSDOM('<html></html>',{url:'https://milangrubor.com/'});
  Object.defineProperty(quota.window,'localStorage',{value:{getItem(){return 'en';},setItem(){throw new Error('Quota exceeded');}}});
  globalThis.window=quota.window;globalThis.document=quota.window.document;
  assert.equal(getLanguage(),'en');setLanguage('de');assert.equal(getLanguage(),'de');
  const another=new JSDOM('<html></html>',{url:'https://app.milangrubor.com/'});
  globalThis.window=another.window;globalThis.document=another.window.document;assert.equal(getLanguage(),'en');
 }finally{globalThis.window=originalWindow;globalThis.document=originalDocument;setLanguage('en');}
});

test('first-party language links preserve access tokens and avoid external payment and contact links',async()=>{
 const {languageHref}=await import('../assets/i18n/core.js');
 assert.equal(languageHref('/client?token=keep-me#setup=secret','fr'),'/client?token=keep-me&lang=fr#setup=secret');
 assert.equal(languageHref('https://app.milangrubor.com/?view=nutrition','sr'),'https://app.milangrubor.com/?view=nutrition&lang=sr');
 for(const value of ['mailto:info@milangrubor.com','tel:+4915204380224','https://billing.stripe.com/p/session?token=keep-me','https://wa.me/4915204380224'])assert.equal(languageHref(value,'fr'),value);
});

test('leaving language settings flushes the latest debounced choice once',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});setLanguage('en');
 const portal=document.querySelector('#portal');let data={profile:{clientId:'client-a',preferences:{language:'en',exerciseLanguage:'fr'},guides:{}}},saved=[];
 let settings;const render=async()=>{portal.replaceChildren();await settings.render(portal);};
 settings=createSettings({getData:()=>data,api:async(action,body)=>{saved.push(body);return structuredClone(body);},setProfile:profile=>data.profile=profile,renderApp:render,onPreferencesChanged:render,navigate(){},signOut(){},renderNotifications(){}});
 await settings.show('language');
 const next=portal.querySelector('.app-language-row .app-language-arrow:last-child');
 next.click();next.click();next.click();assert.equal(saved.length,0);
 const leaving=settings.show('root');await tick(t,0);await tick(t,250);await leaving;
 assert.equal(saved.length,1);assert.equal(saved[0].preferences.language,'sr');assert.equal(portal.dataset.settingsScreen,'root');
 await tick(t,3000);assert.equal(saved.length,1);settings.cancel();
});
