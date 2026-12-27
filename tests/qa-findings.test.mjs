import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {safe,validateFields} from '../assets/planner/ui.js';
import {workoutEditor} from '../assets/training/editor.js';
import {template,startWorkout} from '../assets/training/model.js';
import {createTrainingClient} from '../assets/training/client.js';
import {createGuidePractice} from '../assets/planner/guide-practice.js';

function setup(t,html='<main id="portal"><div class="portal-content"></div></main>'){
 const dom=new JSDOM('<!doctype html><body>'+html+'</body>',{url:'https://app.example',pretendToBeVisual:true}),w=dom.window,previous=new Map();
 for(const [key,value]of Object.entries({window:w,document:w.document,Node:w.Node,Element:w.Element,navigator:w.navigator,Event:w.Event,CustomEvent:w.CustomEvent,MutationObserver:w.MutationObserver,getComputedStyle:w.getComputedStyle.bind(w)})){
  previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 }
 w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=function(){};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 const timeout=globalThis.setTimeout,timers=[];globalThis.setTimeout=(...args)=>{const timer=timeout(...args);timers.push(timer);return timer;};
 t.after(()=>{for(const timer of timers)clearTimeout(timer);globalThis.setTimeout=timeout;dom.window.close();for(const [key,descriptor]of previous)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];});
 return w;
}
const until=async check=>{for(let n=0;n<100;n++){if(check())return;await new Promise(resolve=>setTimeout(resolve,5));}assert.fail('Expected UI state was not reached: '+document.body.textContent.slice(-1200));};
const click=(scope,label)=>{const node=[...scope.querySelectorAll('button')].find(node=>node.textContent.trim()===label);assert.ok(node,'Missing button: '+label);node.click();};

test('correcting invalid reps and retrying publication removes its stale alert, while another action error remains',async t=>{
 const w=setup(t,'<main class="management-content"></main>'),value=template({name:'QA plan',exercises:[{name:'Push-up',type:'bodyweight',setRows:[{reps:10}]}]}),editor=workoutEditor({value,actor:'coach'});
 document.querySelector('main').append(editor);let publications=0;
 const publish=safe(()=>{validateFields(editor);publications++;}),input=editor.querySelector('input[data-value=reps]');
 input.value='8-12';input.dispatchEvent(new w.Event('input',{bubbles:true}));await publish();assert.equal(publications,0);assert.equal(document.querySelectorAll('[role=alert]').length,1);
 await safe(()=>{throw new Error('Unrelated synchronization failure.');})();assert.equal(document.querySelectorAll('[role=alert]').length,2);
 input.value='10';input.dispatchEvent(new w.Event('input',{bubbles:true}));await publish();assert.equal(publications,1);assert.equal(value.exercises[0].setRows[0].reps,10);
 assert.deepEqual([...document.querySelectorAll('[role=alert]')].map(node=>node.textContent),['Unrelated synchronization failure.']);
});

test('retrying a client action clears its previous inline error and reports a new failure if needed',async t=>{
 setup(t);let failed=true;const save=safe(()=>{if(failed)throw new Error('Save failed.');return 'saved';});
 await save();assert.equal(document.querySelector('[data-portal-error]').textContent,'Save failed.');
 failed=false;assert.equal(await save(),'saved');assert.equal(document.querySelector('[data-portal-error]'),null);
 failed=true;await save();assert.equal(document.querySelectorAll('[role=alert]').length,1);
});

test('history duration displays rounded minutes without rewriting seconds when another field is saved',async t=>{
 const w=setup(t),practice=createGuidePractice(),session=startWorkout(null,[],Date.now());session.name='QA duration';session.status='complete';session.durationSeconds=176;session.completedAt=Date.now();session.revision=1;practice.state.sessions.push(session);
 const seen=[];practice.subscribe(row=>{if(row.action==='training-save'){seen.push({note:row.input.value.workoutNote,status:row.input.value.status});}});const controller=createTrainingClient({api:practice.request});t.after(()=>{controller.dispose();practice.dispose();});
 await controller.mount(document.querySelector('.portal-content'),practice.data);void controller.openHistoryId(session.id);click(document.querySelector('dialog[open]'),'Edit');
 const duration=document.querySelector('input[aria-label="Duration (minutes)"]');assert.ok(duration);assert.equal(duration.value,'3');
 assert.equal(practice.state.sessions.find(row=>row.id===session.id).durationSeconds,176);
 const note=document.querySelector('input[aria-label="Workout note (optional)"]');assert.ok(note);assert.ok(note.closest('.training-workout-sheet'),'Note must belong to the editing sheet');note.value='Corrected note';note.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(controller.pending(),true,'Note input stages a save');click(document.querySelector('.training-workout-sheet'),'Save');
 await until(()=>!document.querySelector('.training-workout-sheet'));const saved=practice.state.sessions.find(row=>row.id===session.id);assert.equal(saved.durationSeconds,176);assert.equal(saved.workoutNote,'Corrected note',JSON.stringify(seen));
});

test('finishing retains measured seconds and a summary note never rounds the stored duration',async t=>{
 const w=setup(t);const practice=createGuidePractice(),session=startWorkout(practice.state.coachTemplates[0],[],Date.now()-176000);session.name='QA active duration';session.revision=1;for(const exercise of session.exercises)for(const set of exercise.setRows){set.weightKg=20;set.completed=true;}practice.state.sessions.push(session);
 const controller=createTrainingClient({api:practice.request});t.after(()=>{controller.dispose();practice.dispose();});await controller.mount(document.querySelector('.portal-content'),practice.data);
 click(document,'Resume workout');click(document.querySelector('.training-workout-sheet'),'Finish');await until(()=>practice.state.sessions.find(row=>row.id===session.id).status==='complete');
 const saved=practice.state.sessions.find(row=>row.id===session.id);assert.ok(Math.abs(saved.durationSeconds-176)<=1);await until(()=>document.querySelector('.strong-celebration'));const note=document.querySelector('.strong-celebration input[aria-label="Workout note (optional)"]');note.value='Measured precisely';note.dispatchEvent(new w.Event('input',{bubbles:true}));await controller.flush();assert.equal(practice.state.sessions.find(row=>row.id===session.id).durationSeconds,saved.durationSeconds);assert.equal(practice.state.sessions.find(row=>row.id===session.id).workoutNote,'Measured precisely');
});
