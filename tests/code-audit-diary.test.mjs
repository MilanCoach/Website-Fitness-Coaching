import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {emptyPlan,normalisePlan} from '../assets/planner/model.js';
async function until(predicate){for(let i=0;i<200;i++){if(predicate())return;await new Promise(setImmediate);}assert.fail('Expected diary state did not appear');}
const clock=Date.now;
const findButton=(root,text)=>[...root.querySelectorAll('button')].find(button=>button.textContent===text);
async function fixture(suffix){
 const dom=new JSDOM('<!doctype html><main id="portal"></main>',{url:'https://coaching.example/client',pretendToBeVisual:true});
 for(const key of ['window','document','Node','location','history','Event','CustomEvent','localStorage','sessionStorage'])globalThis[key]=dom.window[key];
 dom.window.scrollTo=()=>{};dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new dom.window.Event('close'));};
 const plan=emptyPlan();plan.mode='targets';plan.targets={kcal:2400,protein:180,carbs:285,fat:60};
 const version={id:'nutrition-v1',kind:'nutrition',title:'Targets',sequence:1,plan:normalisePlan(plan)},requests=[],profile={name:'Client',preferences:{language:'en',foodLanguage:'en',massUnit:'g'},guides:{}},state={gate:null};
 const meal={id:'meal-a',name:'Oats',ingredients:[{id:'oats',food:{id:'oats',name:'Oats',nutrients:{kcal:370}},quantity:80,unit:'g',swaps:[]}]};
 globalThis.fetch=async(url,input)=>{const action=String(url).split('/').at(-1),body=JSON.parse(input.body);requests.push({action,body});
  if(action==='seen')return Response.json({ok:true});if(action==='training-state')return Response.json({bodyWeights:[],cardioLogs:[],sessions:[],coachTemplates:[]});if(action==='schedule-state')return Response.json({notice:null,workouts:[],upcoming:[],timeZone:'UTC'});if(action==='bootstrap'){if(state.gate)await state.gate;return Response.json({profile,versions:[version],current:{nutrition:version,training:null},personalPlan:null,ownPlan:null,templates:[],checkins:[]});}
  if(action==='day')return Response.json({date:body.date,planId:version.id,revision:0,targets:plan.targets,meals:[structuredClone(meal)]});
  if(action==='day-save')return Response.json({...body.day,revision:body.day.revision+1});
  throw new Error('Unexpected request '+action);
 };
 const client=await import('../assets/planner/client.js?'+suffix);await client.startClient();const root=document.querySelector('#portal');findButton(root,'Nutrition').click();await until(()=>root.querySelector('.nut-meal-name'));root.querySelector('.nut-meal-name').dispatchEvent(new dom.window.CustomEvent('nut-single-tap'));await until(()=>root.querySelector('.ingredient-open'));
 return {dom,root,requests,state,change(value){const input=document.querySelector('input[aria-label="Quantity of Oats"]');input.value=String(value);input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));}};
}
test('returning to an unchanged diary preserves its date, revision and working save controls',async()=>{
 const f=await fixture('unchanged-diary'),before=f.requests.filter(row=>row.action==='bootstrap').length;
 Date.now=()=>clock()+31000;f.dom.window.dispatchEvent(new f.dom.window.Event('focus'));await until(()=>f.requests.filter(row=>row.action==='bootstrap').length>before);await new Promise(setImmediate);
 f.change(120);findButton(f.root,'Home').click();await until(()=>!!f.root.querySelector('.home-greeting'));
 const saved=f.requests.find(row=>row.action==='day-save').body.day;assert.match(saved.date,/^\d{4}-\d{2}-\d{2}$/);assert.equal(saved.revision,0);assert.equal(saved.meals[0].ingredients[0].quantity,120);f.dom.window.close();Date.now=clock;
});
test('edits made while the focus refresh is waiting are retained and saved',async()=>{
 const f=await fixture('in-flight-diary');let release;f.state.gate=new Promise(resolve=>{release=resolve;});
 Date.now=()=>clock()+31000;f.dom.window.dispatchEvent(new f.dom.window.Event('focus'));f.change(135);release();await new Promise(setImmediate);
 assert.equal(f.root.querySelector('input[aria-label="Quantity of Oats"]').value,'135');
 f.state.gate=null;findButton(f.root,'Home').click();await until(()=>!!f.root.querySelector('.home-greeting'));
 assert.equal(f.requests.find(row=>row.action==='day-save').body.day.meals[0].ingredients[0].quantity,135);f.dom.window.close();Date.now=clock;
});
