import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {webcrypto} from 'node:crypto';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {IDBFactory} from 'fake-indexeddb';
import {PDFDocument} from 'pdf-lib';
import {zipSync,unzipSync} from 'fflate';
import {createExampleSession} from '../assets/onboarding/example-session.js';
import {makePDF} from '../server/onboarding-pdf.js';

const root=new URL('../',import.meta.url),until=async check=>{for(let n=0;n<200;n++){if(check())return;await new Promise(resolve=>setTimeout(resolve,10));}assert.fail('Expected form state did not appear.');};
const bundled=build({entryPoints:[new URL('../assets/onboarding/app.js',import.meta.url).pathname],bundle:true,format:'iife',platform:'browser',write:false,logLevel:'silent',plugins:[{name:'pdf-boundary',setup(b){b.onResolve({filter:/vendor\/onboarding-example-pdf\.js$/},()=>({path:'test-pdf',namespace:'pdf-test'}));b.onLoad({filter:/.*/,namespace:'pdf-test'},()=>({contents:"export async function makePDF(){return new TextEncoder().encode('%PDF-1.7 form-boundary');} export function zipSync(){return new Uint8Array([80,75,3,4]);}",loader:'js'}));}}]}).then(r=>r.outputFiles[0].text);

async function render(t,kind){
 const html=await readFile(new URL('../onboarding.html',import.meta.url),'utf8'),dom=new JSDOM(html,{url:'https://coaching.example/onboarding/example/'+kind,runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,requests=[],downloads=[];
 Object.defineProperty(w.crypto,'subtle',{value:webcrypto.subtle});Object.defineProperty(w.crypto,'randomUUID',{value:()=>webcrypto.randomUUID()});
 Object.assign(w,{TextEncoder,TextDecoder,structuredClone,indexedDB:new IDBFactory(),CSS:{escape:s=>s},fetch:async(...args)=>{requests.push(args);throw new Error('Public examples must not send private API requests.');}});
 w.HTMLElement.prototype.scrollIntoView=function(){};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(value){this.returnValue=value;this.open=false;this.dispatchEvent(new w.Event('close'));};
 w.URL.createObjectURL=blob=>{downloads.push(blob);return 'blob:https://coaching.example/local-document';};w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
 w.eval(await readFile(new URL('../assets/vendor/libphonenumber-max.js',import.meta.url),'utf8'));
 w.eval(await bundled);await until(()=>w.document.querySelector('#document-form')||w.document.body.textContent.includes('Document unavailable'));
 assert.ok(w.document.querySelector('#document-form'),w.document.body.textContent);
 t.after(()=>dom.window.close());
 const input=(selector,value)=>{const node=w.document.querySelector(selector);assert.ok(node,selector);if(node.type==='checkbox')node.checked=value;else node.value=value;node.dispatchEvent(new w.Event(node.type==='checkbox'?'change':'input',{bubbles:true}));return node;};
 return {w,input,requests,downloads,findButton:label=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===label)};
}
test('public contract uses the production form: fields, terms, referral, submission, downloads and payment setup all work',async t=>{
 const {w,input,requests,downloads,findButton}=await render(t,'contract');
 assert.equal(w.document.querySelectorAll('.contract-details').length,3);assert.equal(w.document.querySelector('[data-path="paymentMethodPreference"]:checked').value,'sepa_debit');
 for(const [field,value]of Object.entries({name:'Alex Tester',birthDate:'1999-02-01',street:'Client Street 2',postcode:'24103',city:'Kiel',email:'alex@example.com',phone:'+4915123456789'}))input('#identity-'+field,value);
 input('#identity-country','Germany');input('#consent-accept',true);input('#consent-privacy',true);input('[data-path="stripeRecurringConsent"]',true);
 const disclosure=w.document.querySelector('.intake-referral details');disclosure.open=true;input('[name=referralCode]','MG-7K4M-9Q2R-8V6N');findButton('Apply').click();await until(()=>w.document.querySelector('.referral-saved').textContent.includes('saved'));
 assert.equal(w.document.querySelector('#document-form').checkValidity(),true,[...w.document.querySelectorAll(':invalid')].map(n=>n.id+':'+n.validationMessage).join(', '));
 w.document.querySelector('#document-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>findButton('Download'));
 findButton('Download').click();await until(()=>downloads.length===1);findButton('Download all documents as ZIP').click();await until(()=>downloads.length===2);
 findButton('Open payment setup').click();await until(()=>findButton('Continue to secure payment setup'));
 findButton('Continue to secure payment setup').click();await until(()=>w.document.body.textContent.includes('Payment method saved'));
 assert.equal(requests.length,0);assert.doesNotMatch(w.document.body.textContent,/demo|warning|sample only/i);
});
test('public questionnaire keeps its existing fields, offers sharing before app setup and produces downloads',async t=>{
 const {w,input,requests,findButton}=await render(t,'questionnaire');
 assert.ok(w.document.querySelector('#answers-goals'));assert.ok(w.document.querySelector('.questionnaire-referral'));assert.equal(w.document.querySelectorAll('.contract-details').length,0);
 for(const field of w.document.querySelectorAll('textarea[data-path]'))input('#'+field.id,'Information for my coaching.');
 input('[data-path=accurate]',true);w.document.querySelector('#document-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 await until(()=>findButton('Download')||w.document.querySelector('dialog[open]'));
 const confirm=findButton('Continue');if(confirm)confirm.click();await until(()=>findButton('Download'));
 assert.ok(findButton('Download all documents as ZIP'));assert.ok(w.document.querySelector('.questionnaire-referral'));assert.equal(requests.length,0);
});
test('example downloads use the real PDF generator and ZIP exporter, including complete filled answers and selected files',async t=>{
 const previousLocation=globalThis.location,previousFetch=globalThis.fetch,previousSession=globalThis.sessionStorage;
 globalThis.location={origin:'https://coaching.example'};globalThis.sessionStorage={getItem:()=>null,setItem:()=>{}};
 globalThis.fetch=async request=>{const pathname=new URL(typeof request==='string'?request:request.url).pathname;assert.match(pathname,/^\/assets\/onboarding\//);return new Response(await readFile(new URL('.'+pathname,root)));};
 t.after(()=>{globalThis.location=previousLocation;globalThis.fetch=previousFetch;globalThis.sessionStorage=previousSession;});
 for(const kind of ['contract','questionnaire']){
  const session=createExampleSession(kind,{pdfTools:async()=>({makePDF,zipSync})}),view=await session.api('view'),file=new File(['My current training plan'],'training.txt',{type:'text/plain'});
  session.setFiles(kind==='questionnaire'?[{file,description:'Current plan'}]:[]);
  const data={identity:{name:'Alex Example',birthDate:'1999-02-01',street:'Example Street 1',postcode:'24103',city:'Kiel',country:'DE',email:'alex@example.com',phone:'+4915123456789',coachingLanguage:'en'},consents:{accept:true,privacy:true,health:true,media:true},paymentMethodPreference:'sepa_debit',stripeRecurringConsent:true,answers:{goals:'Improve strength and daily habits.',routine:'An individual answer. '.repeat(200)},accurate:true};
  const submitted=await session.api('submit',data),receipt=await session.api('receipt',{receipt:submitted.receipt}),blob=await session.download('file',{file:'document'}),bytes=new Uint8Array(await blob.arrayBuffer());
  assert.equal(new TextDecoder().decode(bytes.slice(0,5)),'%PDF-');assert.ok((await PDFDocument.load(bytes)).getPageCount()>1);
  const zip=unzipSync(new Uint8Array(await(await session.download('bundle',{})).arrayBuffer()));assert.ok(Object.keys(zip).some(name=>name.endsWith('.pdf')));
  if(kind==='questionnaire'){assert.equal(receipt.files.length,2);assert.equal(new TextDecoder().decode(zip['attachment-0-training.txt']),'My current training plan');assert.equal(view.referral.share.url.includes('/onboarding/example/contract'),true);}
 }
});
