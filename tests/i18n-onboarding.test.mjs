import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {webcrypto} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {build} from 'esbuild';
import {IDBFactory} from 'fake-indexeddb';
import {countryMatches,countryLabel,exactCountry} from '../assets/onboarding/countries.js';
import {onboardingRows,onboardingText} from '../assets/onboarding/i18n.js';

const root=new URL('../',import.meta.url),turn=()=>new Promise(resolve=>setTimeout(resolve,0));
const until=async predicate=>{for(let count=0;count<200;count++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,10));}assert.fail('Expected translated interface did not appear.');};
const bundle=async source=>(await build({stdin:{contents:source,resolveDir:root.pathname,sourcefile:'i18n-test-entry.js'},bundle:true,format:'iife',platform:'browser',write:false,logLevel:'silent'})).outputFiles[0].text;
const interfaceBundle=bundle("import * as core from './assets/i18n/core.js';import * as ui from './assets/onboarding/i18n.js';window.fixture={...core,...ui};");

test('all onboarding phrase rows cover four languages and country selection retains ISO identity',()=>{
 for(const row of onboardingRows){assert.equal(row.length,4,row[0]);assert.ok(row.every(text=>typeof text==='string'&&text.trim()),row[0]);}
 assert.equal(onboardingText('Full legal name','fr'),'Nom légal complet');
 assert.equal(onboardingText('Your offer has expired','de'),'Dein Angebot ist abgelaufen');
 assert.equal(onboardingText('1 of 7 · Overview','sr'),'1 od 7 · Pregled');
 assert.equal(countryLabel('DE','fr'),'Allemagne');assert.equal(countryLabel('RS','sr'),'Srbija');
 assert.equal(countryMatches('', 'de')[0].name,'Deutschland');assert.equal(countryMatches('Allemagne','sr')[0].code,'DE');
 assert.equal(exactCountry('Deutschland').code,'DE');assert.equal(exactCountry('Немачка').code,'DE');
});

test('onboarding selectors change dynamically inserted interface text without changing answers, consent or legal text',async t=>{
 const dom=new JSDOM('<body><select id="language"><option disabled>Français</option></select><h1>Your details</h1><label for="name">Full legal name</label><input id="name" value="Your details"><textarea>Save</textarea><input type="checkbox" checked data-path="consents.accept"><div class="legal-body" lang="en"><p>Privacy</p></div><div class="download-row"><span>Save</span></div><div id="dynamic"></div><a id="dashboard" href="/client#view=training">Client</a><a id="app-link" href="https://app.milangrubor.com/#view=training">App</a><a id="jump" href="#dynamic">Jump</a><a id="external" href="https://billing.stripe.com/p/session">Stripe</a></body>',{url:'https://coaching.example/onboarding?lang=de#token=private',runScripts:'outside-only'});
 t.after(()=>dom.window.close());const w=dom.window;w.eval(await interfaceBundle);const {bindOnboardingLanguage,installOnboardingI18n,setLanguage}=w.fixture;
 bindOnboardingLanguage(w.document.querySelector('#language'));const installed=installOnboardingI18n(w.document.body);t.after(installed.cleanup);
 assert.equal(w.document.querySelector('h1').textContent,'Deine Angaben');assert.equal(w.document.querySelector('#language').options.length,4);
 const input=w.document.querySelector('#name'),consent=w.document.querySelector('[data-path]'),focus=()=>{input.focus();input.setSelectionRange(2,5);};focus();
 w.document.querySelector('#dynamic').innerHTML='<button aria-label="Send feedback">Send feedback</button>';
 const select=w.document.querySelector('#language');select.value='fr';select.dispatchEvent(new w.Event('change',{bubbles:true}));await turn();
 assert.equal(w.document.querySelector('h1').textContent,'Tes coordonnées');assert.equal(w.document.querySelector('#dynamic button').textContent,'Envoyer mon retour');assert.equal(w.document.querySelector('#dynamic button').getAttribute('aria-label'),'Envoyer mon retour');
 assert.equal(input.value,'Your details');assert.equal(w.document.querySelector('textarea').value,'Save');assert.equal(consent.checked,true);assert.equal(w.document.activeElement,input);assert.equal(input.selectionStart,2);assert.equal(input.selectionEnd,5);
 assert.equal(w.document.querySelector('.legal-body p').textContent,'Privacy');assert.equal(w.document.querySelector('.download-row span').textContent,'Save');
 assert.equal(w.localStorage.getItem('mg-language'),'fr');assert.equal(w.localStorage.getItem('mg-questionnaire-language'),'fr');assert.equal(new URL(w.location.href).searchParams.get('lang'),'fr');assert.equal(w.location.hash,'#token=private');assert.equal(w.document.querySelector('#dashboard').getAttribute('href'),'/client?lang=fr#view=training');assert.equal(w.document.querySelector('#app-link').href,'https://app.milangrubor.com/?lang=fr#view=training');assert.equal(w.document.querySelector('#jump').getAttribute('href'),'#dynamic');assert.equal(w.document.querySelector('#external').href,'https://billing.stripe.com/p/session');
 setLanguage('sr');await turn();assert.equal(select.value,'sr');assert.equal(w.document.documentElement.lang,'sr-Latn');assert.equal(w.document.querySelector('h1').textContent,'Tvoji podaci');
 setLanguage('en');await turn();assert.equal(w.document.querySelector('h1').textContent,'Your details');assert.equal(w.document.querySelector('#dynamic button').textContent,'Send feedback');
});

const appBundle=build({entryPoints:[new URL('../assets/onboarding/app.js',import.meta.url).pathname],bundle:true,format:'iife',platform:'browser',write:false,logLevel:'silent',plugins:[{name:'pdf-boundary',setup(b){b.onResolve({filter:/vendor\/onboarding-example-pdf\.js$/},()=>({path:'test-pdf',namespace:'pdf-test'}));b.onLoad({filter:/.*/,namespace:'pdf-test'},()=>({contents:"export async function makePDF(){return new TextEncoder().encode('%PDF-1.7 form-boundary');}export function zipSync(){return new Uint8Array([80,75,3,4]);}",loader:'js'}));}}]}).then(r=>r.outputFiles[0].text);
async function example(t,kind,language){
 const dom=new JSDOM(await readFile(new URL('../onboarding.html',import.meta.url),'utf8'),{url:'https://coaching.example/onboarding/example/'+kind+'?lang='+language,runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;
 t.after(()=>dom.window.close());Object.defineProperty(w.crypto,'subtle',{value:webcrypto.subtle});Object.defineProperty(w.crypto,'randomUUID',{value:()=>webcrypto.randomUUID()});
 Object.assign(w,{TextEncoder,TextDecoder,structuredClone,indexedDB:new IDBFactory(),CSS:{escape:s=>s},fetch:async(url)=>{const pathname=new URL(url,w.location.origin).pathname;if(pathname.startsWith('/assets/onboarding/'))return new Response(await readFile(new URL('.'+pathname,root)));throw new Error('Unexpected API request from public example');},ResizeObserver:class{observe(){}disconnect(){}},matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}})});
 const append=w.document.head.append.bind(w.document.head);w.document.head.append=(...nodes)=>{append(...nodes);for(const node of nodes)if(node.tagName==='LINK')queueMicrotask(()=>node.dispatchEvent(new w.Event('load')));};w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=function(){};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(value){this.returnValue=value;this.open=false;this.dispatchEvent(new w.Event('close'));};
 w.eval(await readFile(new URL('../assets/vendor/libphonenumber-max.js',import.meta.url),'utf8'));w.eval(await appBundle);await until(()=>w.document.querySelector('#document-form,#intake')||w.document.body.textContent.includes('Document unavailable'));await turn();
 assert.ok(w.document.querySelector('#document-form,#intake'),w.document.body.textContent);return w;
}

test('actual questionnaire reads website language and switches all four languages without losing entered answers',async t=>{
 const w=await example(t,'questionnaire','fr');await until(()=>w.MGQuestionnaireI18n?.language==='fr');
 assert.equal(w.document.querySelector('#document-language').value,'fr');assert.equal(w.document.querySelector('.intro-label').textContent,'Un programme adapté à ta vie');
 const goals=w.document.querySelector('[name="goalsText"]');goals.value='Save, Your details, and my own words';goals.dispatchEvent(new w.Event('input',{bubbles:true}));
 for(const [language,label]of [['de','Ein Plan, der in dein Leben passt'],['sr','Plan koji se uklapa u tvoj život'],['en','A plan that fits your life']]){const select=w.document.querySelector('#document-language');select.value=language;select.dispatchEvent(new w.Event('change',{bubbles:true}));await until(()=>w.document.querySelector('.intro-label').textContent===label);assert.equal(goals.value,'Save, Your details, and my own words');assert.equal(w.localStorage.getItem('mg-language'),language);assert.equal(new URL(w.location.href).searchParams.get('lang'),language);}
});

test('actual contract language menu translates interface and preserves its coaching language and signed source clauses',async t=>{
 const w=await example(t,'contract','de');await until(()=>w.document.querySelector('#contract-title').textContent==='Dein Coaching-Vertrag.');
 const select=w.document.querySelector('#document-language');assert.equal(select.options.length,4);assert.equal(select.value,'de');
 const name=w.document.querySelector('#name'),coaching=w.document.querySelector('#coachingLanguage'),clause=w.document.querySelector('.legal-body .clause');const original=clause.textContent,conversationLanguage=coaching.value;
 name.value='Your details';name.dispatchEvent(new w.Event('input',{bubbles:true}));select.value='fr';select.dispatchEvent(new w.Event('change',{bubbles:true}));await until(()=>w.document.querySelector('#contract-title').textContent==='Ton contrat de coaching.');
 assert.equal(name.value,'Your details');assert.equal(coaching.value,conversationLanguage);assert.equal(clause.textContent,original);assert.equal(w.document.querySelector('.legal-body').lang,'en');assert.equal(w.document.querySelector('.language-note').textContent,'Les clauses du contrat sont actuellement en anglais.');
});
