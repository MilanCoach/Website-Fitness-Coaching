import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {dialog} from '../assets/admin/dialog.js';
import {ingredientRow} from '../assets/planner/meals.js';
import {workoutImport} from '../assets/planner/workouts.js';
import {analysis} from '../assets/planner/ui.js';
import {emptyPlan,grams} from '../assets/planner/model.js';
const dom=new JSDOM('<!doctype html><body></body>',{url:'https://coaching.example/admin'});
for(const key of ['window','document','Node','location','history','Event','CustomEvent','localStorage','sessionStorage','FormData'])globalThis[key]=dom.window[key];
dom.window.HTMLElement.prototype.scrollIntoView=function(){};dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(value){this.returnValue=value;this.open=false;this.dispatchEvent(new Event('close'));};
const event=type=>new Event(type,{bubbles:true}),findButton=(root,label)=>[...root.querySelectorAll('button')].find(button=>button.textContent===label);
async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await new Promise(resolve=>setImmediate(resolve));}assert.fail('Expected UI state did not appear.');}
const food={id:'oats',name:'Oats',nutrients:{kcal:370,protein:13,carbs:60,fat:7}},ingredient=()=>({id:'oats',food,quantity:150,unit:'g',swaps:[]});

test('failed invitation submission leaves its dialog and entered values available for retry',async()=>{
 let attempts=0;const done=dialog('Invite','',[{name:'name',label:'Name'},{name:'email',label:'Email',type:'email'}],'Send',async()=>{if(++attempts===1)throw new Error('Try this address again.');}),box=document.querySelector('dialog');box.querySelector('[name=name]').value='Alex Example';box.querySelector('[name=email]').value='alex@example.com';box.querySelector('form').dispatchEvent(event('submit'));await until(()=>box.querySelector('[role=alert]').hidden===false);assert.equal(box.open,true);assert.equal(box.querySelector('[name=email]').value,'alex@example.com');assert.match(box.textContent,/Try this address again/);box.querySelector('form').dispatchEvent(event('submit'));assert.equal((await done).name,'Alex Example');assert.equal(attempts,2);
});
test('quantity conversion round trips retain canonical grams and invalid input is rejected with a field message',()=>{
 const item=ingredient(),row=ingredientRow(item);document.body.append(row);const units=row.querySelector('select[aria-label="Unit for Oats"]'),amount=row.querySelector('input');for(let i=0;i<25;i++){units.value='oz';units.dispatchEvent(event('change'));assert.equal(amount.value,'5.291');units.value='g';units.dispatchEvent(event('change'));assert.equal(amount.value,'150');assert.equal(grams(item),150);}amount.value='-100';amount.dispatchEvent(event('input'));assert.equal(amount.checkValidity(),false);assert.match(row.textContent,/Last valid amount: 150 g/);assert.equal(item.quantity,150);amount.dispatchEvent(event('change'));assert.equal(amount.value,'150');assert.equal(amount.checkValidity(),true);row.remove();
});
test('Strong review renders usable rows, permits commit and shows a retryable commit error inside its dialog',async()=>{
 let fail=true;const calls=[],api=async(action,input)=>{calls.push(input);if(input.commit){if(fail)throw new Error('Connection interrupted. Retry.');return {added:2};}return {ready:2,duplicates:0,outsidePeriod:1,errors:[],conflicts:[],sets:[{date:'2026-12-01',exercise:'Press',set:'1',weightKg:45.359237,reps:8},{date:'2026-12-01',exercise:'Press',set:'2',weightKg:40,reps:9}]};};const done=workoutImport({api}),box=document.querySelector('dialog');const file=box.querySelector('input[type=file]');Object.defineProperty(file,'files',{value:[{size:40,text:async()=>"Date,Exercise Name,Set Order,Weight,Reps\n2026-12-01,Press,1,100,8"}]});file.dispatchEvent(event('change'));await until(()=>box.querySelectorAll('.workout-preview-sets span').length===2);assert.match(box.textContent,/45.36 kg × 8/);assert.equal(findButton(box,'Import workouts').disabled,false);findButton(box,'Import workouts').click();await until(()=>[...box.querySelectorAll('[role=alert]')].some(node=>node.textContent.includes('Connection interrupted')));assert.equal(box.open,true);assert.equal(findButton(box,'Import workouts').disabled,false);fail=false;findButton(box,'Import workouts').click();assert.equal((await done).added,2);assert.equal(calls.filter(input=>input.commit).length,2);
});
test('micronutrient analysis opens directly on nutrients and explains partial totals',async()=>{const p=emptyPlan();p.meals=[{ingredients:[ingredient()]}];const done=analysis(p,p.meals,{tab:'nutrients'}),box=document.querySelector('dialog');assert.equal(box.querySelector('[role=tab][aria-selected=true]').textContent,'Nutrients');assert.match(box.textContent,/Calcium/);assert.match(box.textContent,/Unknown/);findButton(box,'Close').click();await done;});
