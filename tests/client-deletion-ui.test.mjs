import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {deletionControl} from '../assets/admin/client-deletion.js';
import {adminFormat,adminText,adminTranslationRows} from '../assets/admin/text.js';

const preview={id:'preview-1',name:'Save & Training <Milan> {email}',email:'client@example.com',blockers:[],removes:['Client profile from the dashboard','Sign-in access, invitations and download links','Online plans, logs, questionnaires, photos and attachments'],retains:['Signed contracts and guardian approvals','Billing records and referral audit history','Existing Mac archive and time-limited backups']};
const serviceError='The service is temporarily unavailable. Please try again; your entries are kept on this page.';
const expected={
 en:{title:'Delete '+preview.name+'?',prompt:'Type client@example.com to confirm',first:'Client profile from the dashboard',retained:'Signed contracts and guardian approvals',error:serviceError,success:'Client removed permanently.'},
 de:{title:preview.name+' löschen?',prompt:'Gib zur Bestätigung client@example.com ein',first:'Klientenprofil im Dashboard',retained:'Unterschriebene Verträge und Zustimmungen der Sorgeberechtigten',error:'Der Dienst ist vorübergehend nicht verfügbar. Versuche es erneut; deine Eingaben bleiben auf dieser Seite erhalten.',success:'Klient endgültig entfernt.'},
 fr:{title:'Supprimer '+preview.name+' ?',prompt:'Saisis client@example.com pour confirmer',first:'Profil du client dans le tableau de bord',retained:'Contrats signés et accords des représentants légaux',error:'Le service est temporairement indisponible. Réessaie ; tes saisies restent sur cette page.',success:'Client supprimé définitivement.'},
 sr:{title:'Obrisati '+preview.name+'?',prompt:'Unesi client@example.com za potvrdu',first:'Profil klijenta sa kontrolne table',retained:'Potpisani ugovori i saglasnosti staratelja',error:'Usluga je trenutno nedostupna. Pokušaj ponovo; uneti podaci ostaju na ovoj stranici.',success:'Klijent je trajno uklonjen.'}
};
const settle=()=>new Promise(resolve=>setImmediate(resolve));

function environment(language){
 const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://admin.example/admin?lang='+language});
 const previous=new Map();for(const key of ['window','document','Node','Event']){previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value:dom.window[key],configurable:true,writable:true});}
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new dom.window.Event('close'));};
 return ()=>{dom.window.close();for(const [key,descriptor]of previous)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];};
}

for(const language of ['en','de','fr','sr'])test('client removal uses '+language+' throughout and preserves the confirmation after an API error',async()=>{
 const cleanup=environment(language),calls=[],flashes=[];let attempts=0;
 try{
  const ctx={api:async(action,body)=>{calls.push({action,body});if(action==='admin/client-delete-preview')return structuredClone(preview);if(++attempts===1)throw Object.assign(new Error(serviceError),{code:'service_unavailable',requestId:'test-reference'});return {ok:true,filesPending:false};},error:error=>assert.fail(error.message),refresh:async()=>{},go:route=>assert.deepEqual(route,{view:'clients'}),flash:text=>flashes.push(text)};
  document.body.append(deletionControl(ctx,{id:'client-1'}));document.querySelector('.client-removal button').click();await settle();
  const dialog=document.querySelector('dialog'),form=dialog.querySelector('form'),email=dialog.querySelector('#delete-client-email'),safety=dialog.querySelector('#delete-client-safety'),submit=form.querySelector('button[type="submit"]');
  assert.equal(dialog.querySelector('h2').textContent,expected[language].title);assert.equal(dialog.querySelector('label[for="delete-client-email"]').textContent,expected[language].prompt);
  assert.equal(dialog.querySelector('ul li').textContent,expected[language].first);assert.equal(dialog.querySelector('details li').textContent,expected[language].retained);assert.equal(dialog.querySelector('h2').children.length,0,'the client name remains text');
  if(language!=='en')for(const text of [...preview.removes,...preview.retains])assert.equal(dialog.textContent.includes(text),false,text);
  assert.equal(submit.disabled,true);assert.equal(dialog.querySelector('.deletion-armed').hidden,true);
  safety.click();assert.equal(safety.getAttribute('aria-checked'),'true');assert.equal(dialog.querySelector('.deletion-armed').hidden,false);assert.equal(submit.disabled,true);
  email.value='wrong@example.com';email.dispatchEvent(new Event('input'));assert.equal(submit.disabled,true);
  email.value='CLIENT@example.com';email.dispatchEvent(new Event('input'));assert.equal(submit.disabled,false);
  form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  const reference={en:'Reference: test-reference',de:'Referenz: test-reference',fr:'Référence : test-reference',sr:'Referenca: test-reference'}[language];
  assert.equal(dialog.querySelector('[role="alert"]').textContent,expected[language].error+' '+reference);assert.equal(dialog.open,true);assert.equal(email.value,'CLIENT@example.com');assert.equal(safety.checked,true);assert.equal(submit.disabled,false);
  assert.deepEqual(calls[1].body,{id:preview.id,safetySwitch:true,email:'CLIENT@example.com'});
  form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  assert.equal(document.querySelector('dialog'),null);assert.deepEqual(flashes,[expected[language].success]);
 }finally{cleanup();}
});

test('translated billing blockers prevent submission even after entering the correct email',async()=>{
 const cleanup=environment('sr');let confirmations=0;
 try{
  const ctx={api:async action=>{if(action.endsWith('preview'))return {...preview,blockers:['A billing operation is running. Wait for it to finish.']};confirmations++;},error:error=>assert.fail(error.message)};
  document.body.append(deletionControl(ctx,{id:'client-1'}));document.querySelector('button').click();await settle();
  const dialog=document.querySelector('dialog');assert.ok(dialog.textContent.includes('Naplata je u toku. Sačekaj da se završi.'));
  dialog.querySelector('#delete-client-safety').click();const email=dialog.querySelector('#delete-client-email');email.value=preview.email;email.dispatchEvent(new Event('input'));
  assert.equal(dialog.querySelector('button[type="submit"]').disabled,true);dialog.querySelector('form').dispatchEvent(new Event('submit',{cancelable:true}));await settle();assert.equal(confirmations,0);
 }finally{cleanup();}
});

test('deletion templates preserve placeholders in every language and interpolate names verbatim',()=>{
 for(const source of ['Delete {name}?','Type {email} to confirm'])for(const translated of adminTranslationRows[source])assert.deepEqual(translated.match(/\{\w+\}/g),source.match(/\{\w+\}/g));
 assert.equal(adminFormat('Delete {name}?',{name:'$& {email} <Milan>'},'sr'),'Obrisati $& {email} <Milan>?');
 const messages=['Enable the safety switch before removing a client.','Type the client’s full email address to confirm.','This confirmation expired. Open a fresh deletion preview.','This client’s records changed. Open a fresh deletion preview.','Resolve the active billing or document submission before removing this client.','Client removed. Remaining file cleanup is queued.'];
 for(const language of ['de','fr','sr'])for(const message of messages)assert.notEqual(adminText(message,language),message);
});
