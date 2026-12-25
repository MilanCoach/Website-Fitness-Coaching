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
 Object.assign(w,{TextEncoder,TextDecoder,structuredClone,indexedDB:new IDBFactory(),CSS:{escape:s=>s},fetch:async(...args)=>{const pathname=new URL(args[0],w.location.origin).pathname;if(pathname.startsWith('/assets/onboarding/')&&!pathname.includes('..'))return new Response(await readFile(new URL('.'+pathname,root)));requests.push(args);throw new Error('Public examples must not send private API requests.');},ResizeObserver:class{observe(){}disconnect(){}},matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}})});
 const append=w.document.head.append.bind(w.document.head);w.document.head.append=(...nodes)=>{append(...nodes);for(const node of nodes)if(node.tagName==='LINK')queueMicrotask(()=>node.dispatchEvent(new w.Event('load')));};w.scrollTo=()=>{};
 w.HTMLElement.prototype.scrollIntoView=function(){};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(value){this.returnValue=value;this.open=false;this.dispatchEvent(new w.Event('close'));};
 w.URL.createObjectURL=blob=>{downloads.push(blob);return 'blob:https://coaching.example/local-document';};w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
 w.eval(await readFile(new URL('../assets/vendor/libphonenumber-max.js',import.meta.url),'utf8'));
 w.eval(await bundled);await until(()=>w.document.querySelector('#document-form,#intake')||w.document.body.textContent.includes('Document unavailable'));
 assert.ok(w.document.querySelector('#document-form,#intake'),w.document.body.textContent);
 t.after(()=>dom.window.close());
 const input=(selector,value)=>{const node=w.document.querySelector(selector);assert.ok(node,selector);if(['checkbox','radio'].includes(node.type))node.checked=value;else node.value=value;node.dispatchEvent(new w.Event(node.type==='checkbox'?'change':'input',{bubbles:true}));return node;};
 return {w,input,requests,downloads,findButton:label=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===label)};
}
test('public contract uses the production offer form and keeps payment blocked pending acceptance',async t=>{
 const {w,input,requests,downloads,findButton}=await render(t,'contract');
 assert.ok(w.document.querySelector('#mgcontract'));assert.equal(w.document.querySelectorAll('.chapter').length>10,true);
 for(const [field,value]of Object.entries({name:'Alex Tester',street:'Client Street 2',postcode:'24103',city:'Kiel',email:'alex@example.com',phone:'+4915123456789'}))input('#'+field,value);
 input('#birthDate-display','01/02/1999');input('#country','Germany');for(const id of ['accept','privacy','whatsapp','health'])input('#consent-'+id,true);assert.equal(w.document.querySelector('[data-path="stripeRecurringConsent"]'),null);
 assert.equal(w.document.querySelector('#document-form').checkValidity(),true,[...w.document.querySelectorAll(':invalid')].map(n=>n.id+':'+n.validationMessage).join(', '));
 w.document.querySelector('#document-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>findButton('Download my copy'));
 assert.match(w.document.body.textContent,/Thank you for your trust/);assert.match(w.document.body.textContent,/You may close this window now/);assert.equal(findButton('Open payment setup'),undefined);
 findButton('Download my copy').click();await until(()=>downloads.length===1);assert.equal(findButton('Download all documents as ZIP'),undefined);
 assert.equal(requests.length,0);
});
test('an invalid contract name shows its validation message and focuses the field before submission',async t=>{
 const {w,input,requests}=await render(t,'contract');
 for(const [field,value]of Object.entries({name:'Alex QA 123',street:'Client Street 2',postcode:'24103',city:'Kiel',email:'alex@example.com',phone:'+4915123456789'}))input('#'+field,value);
 input('#birthDate-display','01/02/1999');input('#country','Germany');for(const id of ['accept','privacy','whatsapp','health'])input('#consent-'+id,true);
 w.document.querySelector('#accept-button').click();
 const error=w.document.querySelector('#form-error');assert.equal(error.hidden,false);assert.match(error.textContent,/full name using letters/);
 assert.equal(w.document.activeElement.id,'name');assert.equal(w.document.querySelector('#name').getAttribute('aria-invalid'),'true');assert.equal(requests.length,0);
 assert.match(w.document.querySelector('#validation-name').textContent,/full name using letters/);assert.match(w.document.querySelector('#name').getAttribute('aria-describedby'),/validation-name/);
 input('#name','Alex QA Décembre');assert.equal(w.document.querySelector('#name').checkValidity(),true);assert.equal(w.document.querySelector('#name').hasAttribute('aria-invalid'),false);assert.equal(w.document.querySelector('#validation-name'),null);
});

test('public questionnaire uses topic and all-section views with age, sex and personal availability',async t=>{
 const {w,input,requests,findButton}=await render(t,'questionnaire');
 assert.ok(w.document.querySelector('#goalsText'));assert.equal(w.document.querySelector('[name=availableDays]'),null);assert.ok(w.document.querySelector('#derived-age').value);
 input('#goalsText','Information for my coaching.');input('[name=experience][value=under1]',true);input('[name=sex][value=M]',true);input('#height','180');input('#weight','80');input('#privateHealth',true);input('[name=trainingLocation][value=gym]',true);input('#gymName','My gym');input('#availabilityRestrictions','No Tuesdays');input('[data-path=accurate]',true);
 w.document.querySelector('[data-mode-choice=all]').click();assert.equal(w.document.querySelector('#availabilityRestrictions').value,'No Tuesdays');
 w.document.querySelector('#intake').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await until(()=>w.document.querySelector('.mg-confirmation'));
 assert.match(w.document.body.textContent,/Your answers have been sent/);assert.equal(findButton('Download all documents as ZIP'),undefined);assert.equal(findButton('Open the app'),undefined);assert.equal(requests.length,0);
});
test('example downloads use the real PDF generator and ZIP exporter, including complete filled answers and selected files',async t=>{
 const previousLocation=globalThis.location,previousFetch=globalThis.fetch,previousSession=globalThis.sessionStorage;
 globalThis.location={origin:'https://coaching.example'};globalThis.sessionStorage={getItem:()=>null,setItem:()=>{}};
 globalThis.fetch=async request=>{const pathname=new URL(typeof request==='string'?request:request.url).pathname;assert.match(pathname,/^\/assets\/onboarding\//);return new Response(await readFile(new URL('.'+pathname,root)));};
 t.after(()=>{globalThis.location=previousLocation;globalThis.fetch=previousFetch;globalThis.sessionStorage=previousSession;});
 for(const kind of ['contract','questionnaire']){
  const session=createExampleSession(kind,{pdfTools:async()=>({makePDF,zipSync})}),view=await session.api('view'),file=new File(['My current training plan'],'training.txt',{type:'text/plain'});
  session.setFiles(kind==='questionnaire'?[{file,description:'Current plan'}]:[]);
  const data={identity:{name:'Alex Example',street:'Example Street 1',postcode:'24103',city:'Kiel',country:'DE',email:'alex@example.com',phone:'+4915123456789',coachingLanguage:'en'},consents:{accept:true,privacy:true,health:true,media:true},paymentMethodPreference:'sepa_debit',stripeRecurringConsent:true,answers:{goals:'Improve strength and daily habits.',routine:'An individual answer. '.repeat(200)},accurate:true};
  const submitted=await session.api('submit',data),receipt=await session.api('receipt',{receipt:submitted.receipt}),blob=await session.download('file',{file:'document'}),bytes=new Uint8Array(await blob.arrayBuffer());
  assert.equal(new TextDecoder().decode(bytes.slice(0,5)),'%PDF-');assert.ok((await PDFDocument.load(bytes)).getPageCount()>1);
  const zip=unzipSync(new Uint8Array(await(await session.download('bundle',{})).arrayBuffer()));assert.ok(Object.keys(zip).some(name=>name.endsWith('.pdf')));
  if(kind==='questionnaire'){assert.equal(receipt.files.length,2);assert.equal(new TextDecoder().decode(zip['attachment-0-training.txt']),'My current training plan');assert.equal(view.referral.share.url.includes('/onboarding/example/contract'),true);}
 }
});
