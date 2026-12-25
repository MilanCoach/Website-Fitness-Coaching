import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {setLanguage} from '../assets/i18n/core.js';
import {adminText,adminFormat} from '../assets/admin/text.js';
import {additionalAdminRows} from '../assets/admin/additional-copy.js';
import {additionalAppRows} from '../assets/planner/nutrition/additional-copy.js';
import {errorRows} from '../assets/i18n/error-copy.js';
import {statusRows,statusText} from '../assets/i18n/status.js';
import {makeApiError} from '../assets/planner/errors.js';
import {renderApplications} from '../assets/admin/applications.js';
import {contractStatus} from '../assets/admin/clients.js';
import {reminderSchedule} from '../assets/admin/reminder-locale.js';
import {extract} from '../scripts/lib/ui-text-audit.mjs';

const tokens=value=>[...value.matchAll(/\{(\w+)\}/gu)].map(match=>match[1]).sort();
test('completed interface dictionaries retain every language and every interpolation value',()=>{
 for(const row of [...additionalAdminRows,...additionalAppRows,...errorRows,...Object.values(statusRows)]){
  assert.equal(row.length,4,row[0]);
  for(const value of row){assert.equal(typeof value,'string');assert.ok(value.trim());assert.deepEqual(tokens(value),tokens(row[0]),row[0]);}
 }
});

function page(t){
 const dom=new JSDOM('<!doctype html><html><body><main></main></body></html>',{url:'https://test.invalid/admin',pretendToBeVisual:true});
 const saved=new Map();
 for(const key of ['window','document','Node','Event','CustomEvent','FormData','HTMLElement']){
  saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value:key==='window'?dom.window:dom.window[key],configurable:true,writable:true});
 }
 dom.window.matchMedia=()=>({matches:false});dom.window.HTMLElement.prototype.scrollIntoView=function(){};
 t.after(()=>{dom.window.close();for(const [key,value]of saved)if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];});
 return dom.window.document.querySelector('main');
}

test('application views translate in every language while names, messages, notes and route keys remain verbatim',async t=>{
 const root=page(t),record={id:'translation-check',name:'Training',email:'translation@example.invalid',contact_method:'video',created_at:1798192800000,review_status:'new',status:'new',message:'Refresh\nNutrition <b>my words</b>',note:'Save\nMy own private note.',booking_state:'not_required'};
 const source=structuredClone(record),calls=[];
 for(const [language,heading,method]of [['de','Anfragen','Videoanruf'],['fr','Candidatures','Appel vidéo'],['sr','Prijave','Video poziv']]){
  setLanguage(language,{persist:false});root.replaceChildren();
  const ctx={content:root,workspaceState:{},api:async action=>{calls.push(action);assert.equal(action,'admin/applications/list');return {applications:[structuredClone(record)]};},go(){},flash(){},error(error){throw error;}};
  await renderApplications(ctx,{view:'applications'});
  assert.equal(root.querySelector('.applications-heading h1').textContent,heading);
  assert.ok(root.querySelector('.applications-method').textContent.includes(method));
  assert.equal(root.querySelector('.applications-title-line h2').textContent,record.name);
  assert.ok([...root.querySelectorAll('.applications-message')].some(node=>node.textContent===record.message));
  assert.equal(root.querySelector('textarea').value,record.note);
  assert.ok(root.querySelector('[data-application-filter="contacted"]'));
  assert.ok(root.querySelector('[data-application-filter="new"]').textContent.startsWith(adminText('New')));
  assert.equal(root.querySelector('.applications-message b'),null);
 }
 assert.deepEqual(record,source);assert.equal(calls.length,3);
});

test('cached status labels and reminder descriptions follow language changes without changing configuration',t=>{
 page(t);const client={contract:{contract_state:'provider_pending'}},status=contractStatus(client),config={trigger:'date',intervalDays:7,cadence:'completion'},before=structuredClone(config);
 for(const [language,expected]of [['de','Wartet auf deine Annahme'],['fr','En attente de ton acceptation'],['sr','Čeka tvoje prihvatanje']]){
  setLanguage(language,{persist:false});assert.equal(status.label,expected);assert.notEqual(reminderSchedule(config),'Every 7 days after completion');
  assert.notEqual(statusText('not_required'),'not required');
 }
 assert.deepEqual(config,before);assert.equal(client.contract.contract_state,'provider_pending');
});

test('localized API failures retain machine codes and interpolation never translates or interprets user text',()=>{
 const error=makeApiError({code:'invalid_email',field:'email'},{language:'fr',status:400});
 assert.equal(error.message,'Saisis une adresse e-mail valide.');assert.equal(error.code,'invalid_email');assert.equal(error.field,'email');
 assert.equal(adminFormat('Referred by {value1}',{value1:'Training {value2} <b>my name</b>'},'fr'),'Parrainé par Training {value2} <b>my name</b>');
 assert.equal(adminText('My own private text','de'),'My own private text');
});

test('UI extraction finds raw rendered sentences and complete interpolated phrases without reporting machine fields',()=>{
 const source="const b=e('button',{class:'button secondary','aria-label':'Open settings'},'Open settings'); const dialog=panel('Delete '+client.name+'?',()=>{}); api('client-delete',{state:'pending'}); const done=button(nt('Save'),()=>{});";
 const found=extract(source,'assets/planner/example.js').entries;
 assert.ok(found.some(row=>row.text==='Open settings'));
 assert.ok(found.some(row=>row.text==='Delete {value1}?'));
 assert.ok(found.every(row=>!['button secondary','client-delete','pending','Save'].includes(row.text)));
});
