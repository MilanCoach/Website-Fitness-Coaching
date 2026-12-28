import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {setLanguage} from '../assets/i18n/core.js';
import {nutritionText as nt,nutritionTranslations} from '../assets/planner/nutrition/locale.js';
import {foodName,validFood,NUTRIENTS} from '../assets/planner/model.js';
import {searchFoods} from '../assets/planner/catalogue.js';

const catalogue=JSON.parse(await readFile(new URL('../assets/planner/ciqual-2025.json',import.meta.url)));
function dom(){
 const value=new JSDOM('<!doctype html><html><head></head><body><main id="portal"></main></body></html>',{url:'https://test.invalid/client',pretendToBeVisual:true});
 for(const name of ['window','document','Node','HTMLElement','HTMLDialogElement','CustomEvent','Event'])globalThis[name]=name==='window'?value.window:value.window[name];
 value.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 value.window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new value.window.Event('close'));};
 return value;
}

test('nutrition source copy has four complete locale slots and nutrient labels cover every non-abbreviation',()=>{
 assert.equal(new Set(nutritionTranslations.map(row=>row[0])).size,nutritionTranslations.length);
 for(const row of nutritionTranslations){assert.equal(row.length,4);for(const value of row)assert.equal(typeof value,'string');}
 for(const entry of Object.values(NUTRIENTS))if(!['EPA','DHA','DPA'].includes(entry.label))assert.ok(nutritionTranslations.some(row=>row[0]===entry.label),entry.label);
 assert.equal(nt('Add food','de-DE'),'Lebensmittel hinzufügen');
 assert.equal(nt('Add food','fr-FR'),'Ajouter un aliment');
 assert.equal(nt('Add food','sr-Latn-RS'),'Dodaj namirnicu');
 assert.equal(nt('Day templates','fr-FR'),'Journées');
 for(const [language,label]of [['en','Loading…'],['de','Wird geladen…'],['fr','Chargement…'],['sr','Učitavanje…']])assert.equal(nt('Loading…',language),label);
 assert.equal(nt('A personal note that does not belong to interface copy','sr'),'A personal note that does not belong to interface copy');
});

test('localized food names and search normalize regional locales and preserve existing snapshots',()=>{
 const banana=catalogue.foods.find(row=>row.id==='ciqual:2025:13005'),before=structuredClone(banana);
 assert.match(foodName(banana,'de-DE'),/^Banane/);
 assert.match(foodName(banana,'sr-Latn-RS'),/^Banana/);
 assert.ok(searchFoods(catalogue.foods,'Hähnchen Brust','de-DE').some(food=>food.id==='ciqual:2025:36017'));
 assert.ok(searchFoods(catalogue.foods,'piletina prsa','sr-Latn-RS').some(food=>food.id==='ciqual:2025:36017'));
 assert.deepEqual(banana,before);
 const missing=catalogue.foods.find(row=>!row.names.de);
 assert.equal(foodName(missing,'de'),missing.names.en);
 assert.equal(catalogue.foods.filter(row=>row.names.de&&row.names.sr).length,176);
 assert.equal(validFood({id:'mine',names:{sr:'Moja namirnica'},nutrients:{}}).names.sr,'Moja namirnica');
});

test('default food search uses the current interface language after a language change',()=>{
 const page=dom();
 try{
  const foods=[{id:'one',name:'A long name',names:{en:'A long name',de:'Apfel'}},{id:'two',name:'Apfel tart',names:{en:'Apfel tart',de:'Ein längerer Apfelkuchen'}}];
  setLanguage('de');assert.equal(searchFoods(foods,'Apfel')[0].id,'one');
  setLanguage('en');assert.equal(searchFoods(foods,'Apfel')[0].id,'two');
 }finally{page.window.close();}
});

test('nutrition note text remains verbatim while its interface controls translate',async()=>{
 const page=dom();
 try{
  setLanguage('de');const {noteSection}=await import('../assets/planner/nutrition/components.js');
  const node=noteSection({},'notes',nt('Notes'),'Nutrition',{editable:false});
  document.body.append(node);
  assert.equal(node.querySelector('.nut-note-toggle').textContent,'Notizen');
  assert.equal(node.querySelector('.nut-prose').textContent,'Nutrition');
 }finally{page.window.close();}
});

test('translated date-range controls remain operable using stable selectors',async()=>{
 const page=dom();
 try{
  const {dateRangeCalendar}=await import('../assets/planner/nutrition/calendar.js');
  for(const language of ['en','de','fr','sr']){
   setLanguage(language);let screen;const state=dateRangeCalendar({screens:{push:value=>{screen=value;document.body.append(value.node);},back(){}},start:'2026-12-20',end:'2026-12-22',language,onSelect(){}});
   const decrease=screen.node.querySelector('[data-range-decrease]');assert.ok(decrease);assert.equal(decrease.getAttribute('aria-label'),nt('Decrease duration'));
   decrease.click();assert.equal(state.end,'2026-12-21');decrease.click();assert.equal(state.end,'2026-12-20');assert.equal(decrease.disabled,true);
   screen.dispose();screen.node.remove();
  }
 }finally{page.window.close();}
});

test('nutrition calendar metric labels refresh after switching languages without a module reload',async()=>{
 const page=dom();
 try{
  const {nutritionCalendar}=await import('../assets/planner/nutrition/calendar.js');
  for(const [language,label]of [['de','Kalorien'],['sr','Kalorije'],['fr','Calories']]){
   setLanguage(language);let screen;nutritionCalendar({screens:{push:value=>{screen=value;document.body.append(value.node);},back(){}},language,date:'2026-12-21',loadMonth:async()=>({days:[]}),onSelect(){}});
   assert.equal(screen.node.querySelector('.nut-calendar-metric').textContent,label+' ⌄');screen.dispose();screen.node.remove();
  }
 }finally{page.window.close();}
});
