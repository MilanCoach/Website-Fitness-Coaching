import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {checkinRows,checkinText} from '../assets/check-in/locale.js';
import {installRows} from '../assets/pwa/install-locale.js';
import {pwaRows,pwaText} from '../assets/pwa/locale.js';
import {tr} from '../assets/training/locale.js';
import {demoText,demoFormat} from '../assets/public/demo-i18n.js';

test('the public demo shares current copy and leaves interpolation values verbatim',()=>{
 assert.equal(demoText('Training enjoyment','sr'),'Uživanje u treningu');
 assert.equal(demoText('Check-ins','sr'),'Check-in');
 assert.equal(demoFormat('{answered} of {total} questions answered',{answered:2,total:6},'sr'),'Odgovoreno na 2 od 6 pitanja');
 assert.equal(demoFormat('Description for {name}',{name:'Training'},'sr'),'Opis za Training');
 assert.equal(demoFormat('{answered}/{total} answered',{answered:2},'de'),'2/{total} beantwortet');
});

const tokens=text=>[...text.matchAll(/\{(\w+)\}/g)].map(match=>match[1]).sort();
test('check-in and offline dictionaries keep all four languages and interpolation fields aligned',()=>{
 for(const row of [...checkinRows,...pwaRows,...installRows]){
  assert.equal(row.length,4,row[0]);
  for(const translated of row){assert.ok(translated.trim(),row[0]);assert.deepEqual(tokens(translated),tokens(row[0]),row[0]);}
 }
 assert.equal(checkinText('{answered}/{total} answered',{answered:3,total:6},'de-DE'),'3/6 beantwortet');
 assert.equal(checkinText('Training enjoyment',{},'sr-Latn'),'Uživanje u treningu');
 assert.equal(pwaText('Enable offline access',{},'fr-FR'),'Activer l’accès hors ligne');
 assert.equal(tr('sr-Latn','training'),'Trening');
 assert.equal(checkinText('My own question',{},'fr'),'My own question');
});

function environment(language='de',query=''){
 const dom=new JSDOM('<!doctype html><html lang="'+language+'"><body><main id="portal"></main></body></html>',{url:'https://app.example/'+query,pretendToBeVisual:true});
 for(const key of ['window','document','Node','location','history','Event','CustomEvent','localStorage'])globalThis[key]=dom.window[key];
 const matchMedia=()=>({matches:true,addEventListener(){},removeEventListener(){}});dom.window.matchMedia=matchMedia;globalThis.matchMedia=matchMedia;
 globalThis.requestAnimationFrame=callback=>callback();
 return dom;
}

test('check-in language changes preserve answers and custom questions in saved drafts',async()=>{
 const dom=environment();let draft=null,revision=0;const writes=[];
 try{
  const {checkinForm}=await import('../assets/check-in/form.js');
  const {permanentQuestions}=await import('../assets/check-in/model.js');
  const view={inviteId:'test-checkin',snapshot:{checkinWeek:{start:'2026-12-07',end:'2026-12-13'}},configuration:{questions:[...permanentQuestions(),{id:'custom',section:'overall',label:'My own question'}],removed:[]},permissions:{media:false},records:{training:{sessions:[]},weights:[],nutrition:{days:[]},cardio:{sessions:[]}}};
  const store={load:async()=>draft,save:async value=>{draft=structuredClone(value);},clear:async()=>{draft=null;}};
  const api=async(action,body)=>{writes.push({action,body});return {revision:++revision};};
  let form=await checkinForm({app:document.querySelector('#portal'),view,store,api});
  assert.equal(document.querySelector('h1').textContent,'Wöchentlicher Check-in');
  assert.ok(document.body.textContent.includes('Freude am Training'));
  assert.ok(document.body.textContent.includes('My own question'));
  const input=document.querySelector('textarea');input.value='Keep Breakfast and all my words unchanged.';input.dispatchEvent(new Event('input'));
  const radio=document.querySelector('input[name="checkin-trainingEnjoyment"][value="4"]');radio.checked=true;radio.dispatchEvent(new Event('change'));
  await form.flush();form.dispose();
  document.documentElement.lang='sr-Latn';
  form=await checkinForm({app:document.querySelector('#portal'),view,store,api});
  assert.equal(document.querySelector('h1').textContent,'Nedeljni check-in');
  assert.ok(document.body.textContent.includes('Uživanje u treningu'));
  assert.equal(document.querySelector('textarea').value,'Keep Breakfast and all my words unchanged.');
  assert.equal(form.state.scores.trainingEnjoyment,4);
  assert.ok(writes.some(row=>row.action==='checkin-draft-save'&&row.body.draft.scores.trainingEnjoyment===4));
  form.dispose();
 }finally{dom.window.close();}
});

test('mobile-only entry honors the URL language and passes it to contract pages',async()=>{
 const dom=environment('en','?lang=fr');
 try{
  const {phoneLanding}=await import('../assets/pwa/phone.js');
  phoneLanding('https://milangrubor.com');
  assert.equal(document.querySelector('h1').textContent,'Disponible uniquement sur mobile');
  const links=[...document.querySelectorAll('nav a')].map(link=>new URL(link.href));
  assert.equal(links.length,2);assert.ok(links.every(url=>url.searchParams.get('lang')==='fr'));
  assert.equal(links[1].hash,'#withdraw');
 }finally{dom.window.close();}
});

test('embedded preview bridge validates the parent, flushes edits and preserves the live profile',async()=>{
 const {readFile}=await import('node:fs/promises'),vm=await import('node:vm');
 const source=await readFile(new URL('../assets/public/app-example.html',import.meta.url),'utf8');
 const initial=source.slice(source.indexOf('// The public preview shares the website language;'),source.indexOf('Gp.data.firstVisit=false;'));
 const bridge=source.slice(source.indexOf('let demoLanguageChange=Promise.resolve();'),source.lastIndexOf("parent.postMessage({channel:'mg-real-app',type:'ready'},'*');"));
 assert.ok(initial.length&&bridge.length);
 let listener;const steps=[],parent={},saved=new Map(),Gp={data:{profile:{preferences:{language:'en',exerciseLanguage:'en'},note:'Do not change my draft'}},request:async(action,profile)=>{assert.equal(action,'profile');steps.push('profile');return structuredClone(profile);}};
 const context=vm.createContext({Gp,Fe:{profile:structuredClone(Gp.data.profile)},location:{origin:'https://example.test',search:'?lang=sr'},parent,window:{addEventListener:(type,fn)=>{assert.equal(type,'message');listener=fn;}},document:{documentElement:{}},localStorage:{setItem:(key,value)=>saved.set(key,value)},URLSearchParams,ms:async()=>steps.push('flush'),Fn:async options=>{assert.equal(options.preserveTraining,true);steps.push('render');}});
 vm.runInContext(initial+bridge,context);
 assert.equal(Gp.data.profile.preferences.language,'sr');
 assert.equal(context.document.documentElement.lang,'sr-Latn');
 listener({source:{},origin:'https://example.test',data:{channel:'mg-real-app',type:'language',language:'de'}});
 listener({source:parent,origin:'https://other.test',data:{channel:'mg-real-app',type:'language',language:'de'}});
 assert.equal(Gp.data.profile.preferences.language,'sr');
 listener({source:parent,origin:'https://example.test',data:{channel:'mg-real-app',type:'language',language:'de'}});
 await vm.runInContext('demoLanguageChange',context);
 assert.deepEqual(steps,['flush','profile','render']);
 assert.equal(context.Fe.profile.preferences.language,'de');
 assert.equal(context.Fe.profile.note,'Do not change my draft');
 assert.equal(saved.get('mg_app_language'),'de');
});

test('standalone legacy check-in language switching preserves unsaved text, ratings and attachment metadata',async()=>{
 const dom=environment('en','?lang=de');
 let saved={data:{weights:{mode:'paste',text:'',rows:[],unit:'kg'},scores:{sleep:4},notes:'My English note stays here.',accurate:false,preferredChannel:'email'},files:[{id:'file-1',name:'Breakfast-Save.txt',type:'text/plain',lastModified:1,description:'Keep this description unchanged.',originalName:'Breakfast-Save.txt'}]};
 const file=new File(['My document'],saved.files[0].name,{type:'text/plain',lastModified:1});
 const store={load:async()=>structuredClone(saved),save:async value=>{saved=structuredClone(value);},loadFile:async()=>file,saveFile:async()=>{},removeFile:async()=>{},clear:async()=>{}};
 const now=Date.now(),view={kind:'checkin',name:'Alex',inviteId:'legacy-test',draftKey:'key',expiresAt:now+7*86400000,serverNow:now,snapshot:{checkinWeek:{start:'2026-12-07',end:'2026-12-13'}},permissions:{media:true,whatsapp:false}};
 const api=async action=>action==='view'?view:{};let dispose;
 try{
  const {startCheckin}=await import('../assets/check-in/app.js');const {setLanguage}=await import('../assets/i18n/core.js');
  dispose=await startCheckin({app:document.querySelector('#portal'),token:'private-test-token',api,storeFactory:async()=>store,renderReceipt:async()=>{}});
  assert.equal(document.querySelector('h1').textContent,'Dein Check-in');
  assert.ok(document.body.textContent.includes('Regelmäßigkeit beim Training'));
  const note=document.querySelector('textarea[aria-label="Möchtest du etwas ergänzen oder fragen?"]');note.value='Unsaved text before language switch.';note.dispatchEvent(new Event('input'));
  setLanguage('sr');await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(document.querySelector('h1').textContent,'Tvoj check-in');
  assert.equal(document.querySelector('textarea[aria-label="Želiš li nešto da dodaš ili pitaš?"]').value,'Unsaved text before language switch.');
  assert.ok(document.body.textContent.includes('Breakfast-Save.txt'));
  assert.equal(document.querySelector('.checkin-file input').value,'Keep this description unchanged.');
  assert.equal(document.querySelector('input[name="score-sleep"][value="4"]').checked,true);
  assert.equal(saved.data.notes,'Unsaved text before language switch.');
 }finally{dispose?.();dom.window.close();}
});

test('installation language selector updates static copy and every step of its interactive guide',async()=>{
 const {readFile}=await import('node:fs/promises');
 const dom=new JSDOM(await readFile(new URL('../app.html',import.meta.url),'utf8'),{url:'https://app.example/install?lang=de',pretendToBeVisual:true});
 for(const key of ['window','document','Node','location','history','Event','CustomEvent','localStorage','MutationObserver'])globalThis[key]=dom.window[key];
 const previousNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
 const previousFetch=globalThis.fetch;globalThis.fetch=async()=>new Response(JSON.stringify({websiteOrigin:'https://website.example',appOrigin:'https://app.example'}),{headers:{'Content-Type':'application/json'}});
 dom.window.mgInstallation={prompt:null,installed:false};
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
 globalThis.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 try{
  await import('../assets/pwa/install.js');await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(document.querySelector('h1').textContent.trim(),'Installiere die App.');
  assert.equal(document.querySelector('[data-install-language]').value,'de');
  document.querySelector('#show-guide').click();await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(document.querySelector('#guide-step-title').textContent,'Teilen-Taste finden');
  assert.ok(document.querySelector('#guide-step-text').textContent.includes('Tippe in Safari auf'));
  const language=document.querySelector('[data-install-language]');language.value='fr';language.dispatchEvent(new Event('change'));await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(document.querySelector('h1').textContent.trim(),'Installe l’application.');
  assert.equal(document.querySelector('#guide-step-title').textContent,'Trouver le bouton Partager');
  assert.equal(document.querySelector('#guide-step-count').textContent,'Étape 1 sur 3');
  document.querySelector('#guide-next').click();await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(document.querySelector('#guide-step-title').textContent,'Sur l’écran d’accueil');
  assert.ok(document.querySelector('#guide-step-text').textContent.includes('Fais défiler le menu Partager'));
  document.querySelector('#guide-next').click();await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(document.querySelector('#guide-step-title').textContent,'Confirmer avec Ajouter');
  assert.equal(new URL(document.querySelector('#android-continue').href).searchParams.get('lang'),'fr');
 }finally{globalThis.fetch=previousFetch;if(previousNavigator)Object.defineProperty(globalThis,'navigator',previousNavigator);dom.window.close();}
});
